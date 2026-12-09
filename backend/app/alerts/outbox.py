"""Durable delivery queue for the single-server prototype."""

from contextlib import closing
from time import time
import sqlite3

from .telegram import TelegramError


class Outbox:
    def __init__(self, database):
        self.database = database
        with closing(self.connect()) as connection:
            connection.execute("""
                CREATE TABLE IF NOT EXISTS deliveries (
                    event_id TEXT NOT NULL,
                    chat_id TEXT NOT NULL,
                    message TEXT NOT NULL,
                    state TEXT NOT NULL DEFAULT 'pending',
                    due REAL NOT NULL DEFAULT 0,
                    attempts INTEGER NOT NULL DEFAULT 0,
                    remote_id INTEGER,
                    PRIMARY KEY (event_id, chat_id)
                )
            """)

    def connect(self):
        return sqlite3.connect(self.database, timeout=30)

    def enqueue(self, deliveries):
        with closing(self.connect()) as connection, connection:
            connection.executemany(
                "INSERT OR IGNORE INTO deliveries (event_id, chat_id, message) VALUES (?, ?, ?)",
                deliveries,
            )

    def status(self):
        with closing(self.connect()) as connection:
            return dict(connection.execute(
                "SELECT state, COUNT(*) FROM deliveries GROUP BY state"
            ))

    def _claim(self, now):
        with closing(self.connect()) as connection, connection:
            connection.execute("BEGIN IMMEDIATE")
            row = connection.execute("""
                SELECT event_id, chat_id, message, attempts FROM deliveries
                WHERE state = 'pending' AND due <= ? ORDER BY due, rowid LIMIT 1
            """, (now,)).fetchone()
            if row is not None:
                connection.execute("""
                    UPDATE deliveries SET state = 'sending', attempts = attempts + 1
                    WHERE event_id = ? AND chat_id = ?
                """, row[:2])
            return row

    def drain(self, client, *, now=None, limit=100):
        counts = {"sent": 0, "retry": 0, "failed": 0, "ambiguous": 0}
        for _ in range(limit):
            current = time() if now is None else now
            row = self._claim(current)
            if row is None:
                break
            event_id, chat_id, message, previous_attempts = row
            due = 0
            remote_id = None
            rate_limited = False
            try:
                remote_id = client.send(chat_id, message)
                outcome, state = "sent", "sent"
            except TelegramError as error:
                if error.ambiguous:
                    outcome, state = "ambiguous", "ambiguous"
                elif error.retryable and previous_attempts < 4:
                    outcome, state = "retry", "pending"
                    rate_limited = error.retry_after is not None
                    due = (time() if now is None else now) + max(
                        error.retry_after or 0, 2 ** (previous_attempts + 1),
                    )
                else:
                    outcome, state = "failed", "failed"
            with closing(self.connect()) as connection, connection:
                connection.execute("""
                    UPDATE deliveries SET state = ?, due = ?, remote_id = ?
                    WHERE event_id = ? AND chat_id = ?
                """, (state, due, remote_id, event_id, chat_id))
                if rate_limited:
                    connection.execute(
                        "UPDATE deliveries SET due = MAX(due, ?) WHERE state = 'pending'",
                        (due,),
                    )
            counts[outcome] += 1
            if rate_limited:
                break
        return counts
