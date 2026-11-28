"""Схемы статистики outcomes."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict


class OutcomeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    bucket: datetime
    category: str
    outcome: str
    reason: str
    count: int
