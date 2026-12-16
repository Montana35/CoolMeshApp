import unittest

from server import _scan_ble_devices


class ScanCompatibilityTests(unittest.TestCase):
    def test_scans_with_static_method(self) -> None:
        expected = [object()]

        class StaticScanner:
            @staticmethod
            def scan() -> list[object]:
                return expected

        self.assertIs(_scan_ble_devices(StaticScanner), expected)

    def test_scans_with_legacy_instance_method(self) -> None:
        expected = [object()]

        class LegacyScanner:
            def __init__(self, address: str | None) -> None:
                self.address = address

            def scan(self) -> list[object]:
                self.assert_no_connection()
                return expected

            def assert_no_connection(self) -> None:
                if self.address is not None:
                    raise AssertionError("Scanner unexpectedly received a radio address.")

        self.assertIs(_scan_ble_devices(LegacyScanner), expected)


if __name__ == "__main__":
    unittest.main()
