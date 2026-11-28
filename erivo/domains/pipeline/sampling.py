"""Детерминированный выбор сохраняемых payload в пачке."""


def allowed_count(
    previous: int,
    batch_size: int,
    limit: int,
    is_new: bool = False,
) -> int:
    return min(batch_size, max(int(is_new), limit - previous, 0))
