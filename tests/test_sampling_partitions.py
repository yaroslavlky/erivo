from datetime import date

from errata.domains.events.partitions import partition_days, partition_name
from errata.domains.pipeline.sampling import allowed_count


def test_sampling_reserves_first_new_event():
    assert allowed_count(0, 10, 0, True) == 1
    assert allowed_count(24, 10, 25) == 1
    assert allowed_count(25, 10, 25) == 0


def test_partition_days_cross_year():
    days = partition_days(date(2025, 12, 31), 2)
    assert [partition_name(d) for d in days] == [
        "events_20251230",
        "events_20251231",
        "events_20260101",
        "events_20260102",
    ]
