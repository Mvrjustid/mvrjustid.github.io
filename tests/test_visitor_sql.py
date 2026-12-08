"""Run with: python -m unittest discover -s tests -p test_visitor_sql.py"""
from pathlib import Path
import sqlite3
import unittest

SCHEMA = (Path(__file__).resolve().parents[1] / 'services/visitor-stats/schema.sql').read_text(encoding='utf-8')


class VisitorSQLTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.db.executescript(SCHEMA)

    def tearDown(self):
        self.db.close()

    def visit(self, token, continent='AS', region='mainland', timestamp=1700000000):
        self.db.execute('INSERT OR IGNORE INTO sessions VALUES (?, ?, ?, ?)', (token, timestamp, continent, region))

    def counts(self):
        return dict(self.db.execute('SELECT key, value FROM counters'))

    def test_retries_count_once_and_first_location_wins(self):
        for _ in range(10):
            self.visit('same-session')
        self.visit('same-session', 'EU', 'uk')
        self.assertEqual(self.counts(), {'total': 1, 'continent:AS': 1, 'region:mainland': 1})

    def test_geographic_totals_and_persistent_history(self):
        self.visit('one')
        self.visit('two', 'EU', 'uk')
        self.visit('three', 'EU', 'europe-other')
        counts = self.counts()
        self.assertEqual(counts['total'], 3)
        self.assertEqual(sum(v for k, v in counts.items() if k.startswith('continent:')), 3)
        self.assertEqual(sum(v for k, v in counts.items() if k.startswith('region:')), 3)
        since = self.db.execute('SELECT value FROM metadata').fetchone()[0]
        self.db.execute('DELETE FROM sessions WHERE created_at < ?', (1700086400,))
        self.assertEqual(self.db.execute('SELECT COUNT(*) FROM sessions').fetchone()[0], 0)
        self.assertEqual(self.counts(), counts)
        self.db.executescript(SCHEMA)
        self.visit('four', 'NA', 'north-america', 1700172800)
        self.assertEqual(self.counts()['total'], 4)
        self.assertEqual(self.db.execute('SELECT value FROM metadata').fetchone()[0], since)

    def test_transaction_rollback_does_not_leave_partial_counts(self):
        self.visit('rolled-back')
        self.db.rollback()
        self.assertEqual(self.counts(), {})
        self.assertEqual(self.db.execute('SELECT COUNT(*) FROM sessions').fetchone()[0], 0)


if __name__ == '__main__':
    unittest.main()
