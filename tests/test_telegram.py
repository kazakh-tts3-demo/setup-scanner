import json
import unittest
from io import BytesIO
from urllib.error import HTTPError

from backend.app.alerts.telegram import AlertMessage, TelegramClient, TelegramError, format_alert
from backend.app.strategy import calculate_levels


class TelegramTests(unittest.TestCase):
    def test_format_includes_shared_signal_fields(self):
        alert = AlertMessage(
            "entry_triggered", "EXAMPLE", "long", "A+",
            calculate_levels(12, 9.5, 2, 10, 21), "https://example.test/setups/123",
        )
        self.assertEqual(format_alert(alert), "\n".join((
            "EXAMPLE · LONG · Entry triggered",
            "Grade: A+",
            "Entry: 12",
            "Stop: 9",
            "TP1: 21 (3.00R)",
            "TP2: 32 (6.67R)",
            "Chart: https://example.test/setups/123",
            "Not investment advice.",
        )))

    def test_send_posts_plain_text(self):
        def transport(request, *, timeout):
            self.assertEqual(request.get_method(), "POST")
            self.assertEqual(request.full_url, "https://api.telegram.org/bot123:test/sendMessage")
            self.assertEqual(json.loads(request.data), {"chat_id": 1234, "text": "A+"})
            self.assertEqual(timeout, 5)
            return BytesIO(b'{"ok":true,"result":{"message_id":42}}')

        self.assertEqual(TelegramClient("123:test", open_url=transport, timeout=5).send(1234, "A+"), 42)

    def test_rate_limit_reports_delay_for_safe_retry(self):
        def transport(request, *, timeout):
            response = BytesIO(b'{"ok":false,"error_code":429,"parameters":{"retry_after":17}}')
            raise HTTPError(request.full_url, 429, "rate limited", {}, response)

        with self.assertRaises(TelegramError) as raised:
            TelegramClient("123:secret", open_url=transport).send(1234, "A+")
        self.assertTrue(raised.exception.retryable)
        self.assertFalse(raised.exception.ambiguous)
        self.assertEqual(raised.exception.retry_after, 17)
        self.assertNotIn("secret", str(raised.exception))
        self.assertTrue(raised.exception.__suppress_context__)

    def test_timeout_and_malformed_success_are_ambiguous(self):
        def timeout(request, **kwargs):
            raise TimeoutError(request.full_url)

        def unreadable(request, **kwargs):
            return BytesIO(b'{"ok":true}')

        for transport in (timeout, unreadable):
            with self.subTest(transport=transport), self.assertRaises(TelegramError) as raised:
                TelegramClient("123:secret", open_url=transport).send(1234, "A+")
            self.assertTrue(raised.exception.ambiguous)
            self.assertFalse(raised.exception.retryable)
            self.assertNotIn("secret", str(raised.exception))

    def test_api_rejection_is_permanent(self):
        def transport(request, *, timeout):
            return BytesIO(b'{"ok":false,"error_code":403}')

        with self.assertRaises(TelegramError) as raised:
            TelegramClient("123:test", open_url=transport).send(1234, "A+")
        self.assertFalse(raised.exception.retryable)
        self.assertFalse(raised.exception.ambiguous)
