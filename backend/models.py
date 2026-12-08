from typing import Optional
from pydantic import BaseModel

class LoginRequest(BaseModel):
    username: str
    password: str

class UserResponse(BaseModel):
    id: int
    username: str
    full_name: str
    role: str
    max_discount_pct: float
    last_login: Optional[str] = None

class DashboardSummary(BaseModel):
    today_sales: float
    today_invoices: int
    yesterday_sales: float
    today_expenses: float
    today_net_cash: float
    today_gross_profit: float
    today_net_profit: float
    total_medicines: int
    stock_cost_value: float
    stock_retail_value: float
    expired_batches: int
    total_customers: int