from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock

from backend.app.alerts.outbox import Outbox
from backend.app.alerts.telegram import TelegramError


class OutboxTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "queue.sqlite3"
        self.outbox = Outbox(self.path)
        self.delivery = ("setup:trigger", "123", "original")

    def test_restarting_and_enqueueing_again_does_not_resend(self):
        client = Mock()
        client.send.return_value = 42
        self.outbox.enqueue([self.delivery])
        self.assertEqual(self.outbox.drain(client)["sent"], 1)
        restarted = Outbox(self.path)
        restarted.enqueue([("setup:trigger", "123", "modified")])
        self.assertEqual(restarted.drain(client)["sent"], 0)
        client.send.assert_called_once_with("123", "original")

    def test_rate_limited_request_waits_until_due(self):
        client = Mock()
        client.send.side_effect = [
            TelegramError("rate limit", retryable=True, retry_after=30), 42, 43,
        ]
        self.outbox.enqueue([self.delivery, ("setup:target", "123", "target")])
        self.assertEqual(self.outbox.drain(client, now=100)["retry"], 1)
        self.assertEqual(self.outbox.drain(client, now=129)["sent"], 0)
        self.assertEqual(self.outbox.drain(client, now=130)["sent"], 2)

    def test_uncertain_delivery_is_not_resent(self):
        client = Mock()
        client.send.side_effect = TelegramError("timeout", ambiguous=True)
        self.outbox.enqueue([self.delivery])
        self.assertEqual(self.outbox.drain(client)["ambiguous"], 1)
        self.assertEqual(self.outbox.drain(client)["ambiguous"], 0)
        client.send.assert_called_once()
