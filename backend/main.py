from datetime import date, datetime, timedelta
import argparse
import os
import shutil
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from database import init_db, get_connection, DB_PATH
from models import LoginRequest, UserResponse, DashboardSummary
from auth import (
    hash_password,
    verify_password,
    is_account_locked,
    calculate_lockout_until,
    MAX_FAILED_ATTEMPTS,
)

app = FastAPI(title="Pharmacy ERP Local Engine", version="1.7.1")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class MedicineCreate(BaseModel):
    code: str | None = None
    name: str
    generic_name: str | None = ""
    brand_name: str | None = ""
    strength: str | None = ""
    category_id: int | None = None
    manufacturer_id: int | None = None
    dosage_form: str = "Tablet"
    pack_size: str = "10x10"
    unit: str = "Tablet"
    default_purchase_price: float = 0.0
    selling_price: float
    mrp: float
    min_selling_price: float
    default_discount_pct: float = 0.0
    tax_rate: float = 0.0
    min_stock_level: int = 10
    reorder_qty: int = 50
    storage_location: str | None = ""
    rx_required: bool = False
    is_active: bool = True
    opening_stock: int = 0
    opening_batch_no: str | None = None
    opening_expiry_date: str | None = None


class CategoryCreate(BaseModel):
    name: str
    description: str | None = ""


class ManufacturerCreate(BaseModel):
    name: str
    contact_person: str | None = ""
    phone: str | None = ""
    country: str = "Pakistan"


class SaleItemInput(BaseModel):
    sale_item_id: int | None = None
    medicine_id: int
    qty: int
    unit_price: float | None = None
    discount_pct: float = 0.0


class SaleCreate(BaseModel):
    cashier_username: str = "admin"
    customer_id: int | None = None
    customer_name: str = "Walk-in Customer"
    payment_method: str = "CASH"  # CASH | CARD | CREDIT
    discount_pct: float = 0.0
    paid_amount: float = 0.0
    items: list[SaleItemInput]


class SaleReturnCreate(BaseModel):
    sale_id: int
    sale_item_id: int
    return_qty: int
    reason: str = "Customer return"
    processed_by: str = "admin"


class CustomerCreate(BaseModel):
    name: str
    phone: str | None = ""
    address: str | None = ""
    credit_limit: float = 0.0


class CustomerPaymentCreate(BaseModel):
    amount: float
    method: str = "CASH"
    notes: str | None = ""
    recorded_by: str = "admin"


class SupplierCreate(BaseModel):
    name: str
    contact_person: str | None = ""
    phone: str | None = ""
    address: str | None = ""


class PurchaseItemInput(BaseModel):
    medicine_id: int
    batch_no: str
    expiry_date: str
    qty: int
    unit_cost: float
    selling_price: float | None = None


class PurchaseCreate(BaseModel):
    supplier_id: int | None = None
    supplier_name: str = "General Distributor"
    invoice_ref: str | None = ""
    payment_status: str = "PAID"  # PAID | CREDIT
    paid_amount: float = 0.0
    created_by: str = "admin"
    items: list[PurchaseItemInput]


class ExpenseCreate(BaseModel):
    category: str
    amount: float
    payment_method: str = "CASH"
    notes: str | None = ""
    recorded_by: str = "admin"


class PharmacySettingsUpdate(BaseModel):
    pharmacy_name: str
    phone: str | None = ""
    address: str | None = ""
    receipt_footer: str | None = ""
    near_expiry_days: int = 90
    updated_by: str = "admin"


class DiscountLimitUpdate(BaseModel):
    max_discount_pct: float
    updated_by: str = "admin"


def ensure_expenses_and_settings_tables(conn):
    cur = conn.cursor()
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS expenses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            created_at TEXT NOT NULL,
            category TEXT NOT NULL,
            amount REAL NOT NULL,
            payment_method TEXT NOT NULL DEFAULT 'CASH',
            notes TEXT,
            recorded_by TEXT NOT NULL
        );
        """
    )
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS pharmacy_settings (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            pharmacy_name TEXT NOT NULL,
            phone TEXT,
            address TEXT,
            receipt_footer TEXT,
            near_expiry_days INTEGER NOT NULL DEFAULT 90
        );
        """
    )
    cur.execute("SELECT COUNT(*) FROM pharmacy_settings WHERE id = 1;")
    if cur.fetchone()[0] == 0:
        cur.execute(
            """
            INSERT INTO pharmacy_settings (id, pharmacy_name, phone, address, receipt_footer, near_expiry_days)
            VALUES (1, 'RAZT MEDICOS & VTTNARY', '0300-0000000', 'Main Market Road', 'Thank you for visiting! Get well soon.', 90);
            """
        )
    conn.commit()


def seed_default_users():
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("SELECT COUNT(*) FROM users;")
    if cur.fetchone()[0] == 0:
        default_users = [
            ("admin", "System Administrator", hash_password("Admin@123"), "ADMIN", 100.0),
            ("pharmacist", "Dr. Sana Pharmacist", hash_password("Pharma@123"), "PHARMACIST", 15.0),
            ("cashier", "Bilal Cashier", hash_password("Cashier@123"), "CASHIER", 5.0),
        ]
        cur.executemany(
            """
            INSERT INTO users (username, full_name, password_hash, role, max_discount_pct)
            VALUES (?, ?, ?, ?, ?)
            """,
            default_users,
        )
        conn.commit()
    conn.close()


@app.on_event("startup")
def on_startup():
    init_db()
    conn = get_connection()
    ensure_expenses_and_settings_tables(conn)
    conn.close()
    seed_default_users()


@app.get("/api/health")
def health_check():
    return {"status": "ok"}


@app.post("/api/auth/login", response_model=UserResponse)
def login(payload: LoginRequest):
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("SELECT * FROM users WHERE username = ?", (payload.username.strip(),))
    user = cur.fetchone()

    if not user:
        conn.close()
        raise HTTPException(status_code=401, detail="Invalid username or password")

    if not user["is_active"]:
        conn.close()
        raise HTTPException(status_code=403, detail="This user account is deactivated")

    locked, now = is_account_locked(user["locked_until"])
    if locked:
        conn.close()
        raise HTTPException(
            status_code=403,
            detail="Account locked for 15 minutes due to failed login attempts",
        )

    if not verify_password(payload.password, user["password_hash"]):
        attempts = user["failed_attempts"] + 1
        locked_until = calculate_lockout_until(attempts, now)
        cur.execute(
            "UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?",
            (attempts, locked_until, user["id"]),
        )
        conn.commit()
        conn.close()
        if attempts >= MAX_FAILED_ATTEMPTS:
            raise HTTPException(
                status_code=403,
                detail="Account locked for 15 minutes due to failed login attempts",
            )
        raise HTTPException(status_code=401, detail="Invalid username or password")

    formatted_login = now.strftime("%d/%m/%Y %I:%M %p")
    cur.execute(
        "UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login = ? WHERE id = ?",
        (formatted_login, user["id"]),
    )
    cur.execute(
        "INSERT INTO audit_logs (created_at, username, action, entity) VALUES (?, ?, ?, ?)",
        (formatted_login, user["username"], "Login", f"user #{user['id']}"),
    )
    conn.commit()
    conn.close()

    return UserResponse(
        id=user["id"],
        username=user["username"],
        full_name=user["full_name"],
        role=user["role"],
        max_discount_pct=user["max_discount_pct"],
        last_login=formatted_login,
    )


@app.get("/api/dashboard/summary", response_model=DashboardSummary)
def dashboard_summary():
    conn = get_connection()
    ensure_expenses_and_settings_tables(conn)
    cur = conn.cursor()

    today = datetime.now()
    today_prefix = today.strftime("%d/%m/%Y")
    yesterday_prefix = (today - timedelta(days=1)).strftime("%d/%m/%Y")

    cur.execute(
        """
        SELECT
            COALESCE(SUM(net_total), 0),
            COUNT(*)
        FROM sales
        WHERE created_at LIKE ? AND status != 'CANCELLED';
        """,
        (f"{today_prefix}%",),
    )
    today_sales, today_invoices = cur.fetchone()

    cur.execute(
        """
        SELECT COALESCE(SUM(net_total), 0)
        FROM sales
        WHERE created_at LIKE ? AND status != 'CANCELLED';
        """,
        (f"{yesterday_prefix}%",),
    )
    yesterday_sales = cur.fetchone()[0]

    cur.execute(
        """
        SELECT COALESCE(SUM(amount), 0)
        FROM expenses
        WHERE created_at LIKE ?;
        """,
        (f"{today_prefix}%",),
    )
    today_expenses = cur.fetchone()[0]

    cur.execute(
        """
        SELECT
            COALESCE(SUM(CASE WHEN payment_method = 'CASH' THEN net_total ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN payment_method = 'CREDIT' THEN MIN(paid_amount, net_total) ELSE 0 END), 0)
        FROM sales
        WHERE created_at LIKE ? AND status != 'CANCELLED';
        """,
        (f"{today_prefix}%",),
    )
    cash_sales, credit_invoice_cash = cur.fetchone()

    cur.execute(
        """
        SELECT COALESCE(SUM(amount), 0)
        FROM customer_payments
        WHERE created_at LIKE ? AND UPPER(method) = 'CASH';
        """,
        (f"{today_prefix}%",),
    )
    customer_cash_collections = cur.fetchone()[0]

    cur.execute(
        """
        SELECT COALESCE(SUM(amount), 0)
        FROM expenses
        WHERE created_at LIKE ? AND UPPER(payment_method) = 'CASH';
        """,
        (f"{today_prefix}%",),
    )
    cash_expenses = cur.fetchone()[0]
    today_net_cash = round(
        float(cash_sales or 0)
        + float(credit_invoice_cash or 0)
        + float(customer_cash_collections or 0)
        - float(cash_expenses or 0),
        2,
    )

    cur.execute(
        """
        SELECT COALESCE(SUM(si.qty * b.unit_cost), 0)
        FROM sale_items si
        JOIN sales s ON si.sale_id = s.id
        LEFT JOIN batches b ON si.batch_id = b.id
        WHERE s.created_at LIKE ? AND s.status != 'CANCELLED';
        """,
        (f"{today_prefix}%",),
    )
    today_cogs = cur.fetchone()[0]

    today_gross_profit = round(float(today_sales or 0) - float(today_cogs or 0), 2)
    today_net_profit = round(today_gross_profit - float(today_expenses or 0), 2)

    cur.execute("SELECT COUNT(*) FROM medicines WHERE is_active = 1;")
    total_medicines = cur.fetchone()[0]

    cur.execute("SELECT COUNT(*) FROM customers WHERE is_active = 1;")
    total_customers = cur.fetchone()[0]

    cur.execute(
        "SELECT COALESCE(SUM(available_qty * unit_cost), 0) FROM batches WHERE expiry_date > date('now');"
    )
    stock_cost_value = cur.fetchone()[0]

    cur.execute(
        "SELECT COALESCE(SUM(available_qty * selling_price), 0) FROM batches WHERE expiry_date > date('now');"
    )
    stock_retail_value = cur.fetchone()[0]

    cur.execute(
        "SELECT COUNT(*) FROM batches WHERE expiry_date <= date('now') AND available_qty > 0;"
    )
    expired_batches = cur.fetchone()[0]

    conn.close()

    return DashboardSummary(
        today_sales=round(float(today_sales or 0), 2),
        today_invoices=int(today_invoices or 0),
        yesterday_sales=round(float(yesterday_sales or 0), 2),
        today_expenses=round(float(today_expenses or 0), 2),
        today_net_cash=today_net_cash,
        today_gross_profit=today_gross_profit,
        today_net_profit=today_net_profit,
        total_medicines=total_medicines,
        stock_cost_value=stock_cost_value,
        stock_retail_value=stock_retail_value,
        expired_batches=expired_batches,
        total_customers=total_customers,
    )


@app.get("/api/categories")
def list_categories():
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("SELECT * FROM categories WHERE is_active = 1 ORDER BY name ASC;")
    rows = [dict(r) for r in cur.fetchall()]
    conn.close()
    return rows


@app.post("/api/categories")
def create_category(payload: CategoryCreate):
    conn = get_connection()
    cur = conn.cursor()
    try:
        cur.execute(
            "INSERT INTO categories (name, description) VALUES (?, ?);",
            (payload.name.strip(), payload.description or ""),
        )
        conn.commit()
        cat_id = cur.lastrowid
        conn.close()
        return {"id": cat_id, "name": payload.name.strip()}
    except Exception as exc:
        conn.close()
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/manufacturers")
def list_manufacturers():
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("SELECT * FROM manufacturers WHERE is_active = 1 ORDER BY name ASC;")
    rows = [dict(r) for r in cur.fetchall()]
    conn.close()
    return rows


@app.post("/api/manufacturers")
def create_manufacturer(payload: ManufacturerCreate):
    conn = get_connection()
    cur = conn.cursor()
    try:
        cur.execute(
            "INSERT INTO manufacturers (name, contact_person, phone, country) VALUES (?, ?, ?, ?);",
            (
                payload.name.strip(),
                payload.contact_person or "",
                payload.phone or "",
                payload.country or "Pakistan",
            ),
        )
        conn.commit()
        m_id = cur.lastrowid
        conn.close()
        return {"id": m_id, "name": payload.name.strip()}
    except Exception as exc:
        conn.close()
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/medicines")
def list_medicines(search: str = Query(default=""), category_id: int | None = None):
    conn = get_connection()
    cur = conn.cursor()

    query = """
        SELECT
            m.*,
            c.name AS category_name,
            mf.name AS manufacturer_name,
            COALESCE((
                SELECT SUM(b.available_qty)
                FROM batches b
                WHERE b.medicine_id = m.id AND b.expiry_date > date('now')
            ), 0) AS sellable_stock,
            COALESCE((
                SELECT SUM(b.available_qty)
                FROM batches b
                WHERE b.medicine_id = m.id AND b.expiry_date <= date('now')
            ), 0) AS expired_stock,
            (
                SELECT MIN(b.expiry_date)
                FROM batches b
                WHERE b.medicine_id = m.id AND b.available_qty > 0 AND b.expiry_date > date('now')
            ) AS next_expiry
        FROM medicines m
        LEFT JOIN categories c ON m.category_id = c.id
        LEFT JOIN manufacturers mf ON m.manufacturer_id = mf.id
        WHERE 1=1
    """
    params = []

    if search.strip():
        like_q = f"%{search.strip()}%"
        query += " AND (m.name LIKE ? OR m.generic_name LIKE ? OR m.code LIKE ? OR m.strength LIKE ?)"
        params.extend([like_q, like_q, like_q, like_q])

    if category_id:
        query += " AND m.category_id = ?"
        params.append(category_id)

    query += " ORDER BY m.id DESC;"
    cur.execute(query, params)
    rows = [dict(r) for r in cur.fetchall()]
    conn.close()
    return rows


@app.post("/api/medicines")
def create_medicine(payload: MedicineCreate):
    if payload.selling_price > payload.mrp:
        raise HTTPException(status_code=400, detail="Selling price cannot exceed MRP")
    if payload.min_selling_price > payload.selling_price:
        raise HTTPException(
            status_code=400, detail="Minimum selling price cannot exceed selling price"
        )
    if payload.opening_stock > 0 and (
        not payload.opening_batch_no or not payload.opening_expiry_date
    ):
        raise HTTPException(
            status_code=400,
            detail="Opening batch number and expiry date are required when opening stock > 0",
        )

    conn = get_connection()
    cur = conn.cursor()

    try:
        code = payload.code.strip() if payload.code and payload.code.strip() else ""
        if not code:
            cur.execute("SELECT COALESCE(MAX(id), 0) + 1 FROM medicines;")
            next_num = cur.fetchone()[0]
            code = f"MED-{next_num:05d}"

        cur.execute(
            """
            INSERT INTO medicines (
                code, name, generic_name, brand_name, strength, category_id, manufacturer_id,
                dosage_form, pack_size, unit, default_purchase_price, selling_price, mrp,
                min_selling_price, default_discount_pct, tax_rate, min_stock_level, reorder_qty,
                storage_location, rx_required, is_active
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                code,
                payload.name.strip(),
                payload.generic_name or "",
                payload.brand_name or "",
                payload.strength or "",
                payload.category_id,
                payload.manufacturer_id,
                payload.dosage_form,
                payload.pack_size,
                payload.unit,
                payload.default_purchase_price,
                payload.selling_price,
                payload.mrp,
                payload.min_selling_price,
                payload.default_discount_pct,
                payload.tax_rate,
                payload.min_stock_level,
                payload.reorder_qty,
                payload.storage_location or "",
                1 if payload.rx_required else 0,
                1 if payload.is_active else 0,
            ),
        )
        med_id = cur.lastrowid

        if payload.opening_stock > 0:
            now_str = datetime.now().strftime("%d/%m/%Y %I:%M %p")
            cur.execute(
                """
                INSERT INTO batches (
                    medicine_id, batch_no, expiry_date, available_qty, blocked_qty, unit_cost, selling_price
                ) VALUES (?, ?, ?, ?, 0, ?, ?)
                """,
                (
                    med_id,
                    payload.opening_batch_no.strip(),
                    payload.opening_expiry_date.strip(),
                    payload.opening_stock,
                    payload.default_purchase_price,
                    payload.selling_price,
                ),
            )
            batch_id = cur.lastrowid
            cur.execute(
                """
                INSERT INTO stock_movements (
                    created_at, medicine_id, batch_id, movement_type, previous_qty, change_qty, new_qty, reference, reason
                ) VALUES (?, ?, ?, 'OPENING', 0, ?, ?, ?, 'Opening stock')
                """,
                (now_str, med_id, batch_id, payload.opening_stock, payload.opening_stock, code),
            )

        conn.commit()
        conn.close()
        return {"id": med_id, "code": code, "name": payload.name.strip()}
    except Exception as exc:
        conn.close()
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/batches")
def list_batches(search: str = Query(default="")):
    conn = get_connection()
    cur = conn.cursor()
    query = """
        SELECT
            b.*,
            m.code AS medicine_code,
            m.name AS medicine_name,
            m.strength,
            CAST(julianday(b.expiry_date) - julianday('now') AS INTEGER) AS days_left,
            CASE WHEN b.expiry_date <= date('now') THEN 1 ELSE 0 END AS is_expired
        FROM batches b
        JOIN medicines m ON b.medicine_id = m.id
        WHERE 1=1
    """
    params = []
    if search.strip():
        like_q = f"%{search.strip()}%"
        query += " AND (m.name LIKE ? OR b.batch_no LIKE ? OR m.code LIKE ?)"
        params.extend([like_q, like_q, like_q])

    query += " ORDER BY b.expiry_date ASC, b.id ASC;"
    cur.execute(query, params)
    rows = [dict(r) for r in cur.fetchall()]
    conn.close()
    return rows


@app.post("/api/sales")
def create_sale(payload: SaleCreate):
    if not payload.items:
        raise HTTPException(status_code=400, detail="Cart is empty")
    if payload.discount_pct < 0 or payload.discount_pct > 100:
        raise HTTPException(status_code=400, detail="Invalid discount percentage")

    conn = get_connection()
    cur = conn.cursor()

    try:
        cur.execute(
            "SELECT username, max_discount_pct FROM users WHERE username = ?;",
            (payload.cashier_username,),
        )
        cashier = cur.fetchone()
        if cashier and payload.discount_pct > float(cashier["max_discount_pct"]):
            conn.close()
            raise HTTPException(
                status_code=403,
                detail=f"Discount exceeds your limit ({cashier['max_discount_pct']}%)",
            )
        if cashier and any(
            item.discount_pct < 0 or item.discount_pct > float(cashier["max_discount_pct"])
            for item in payload.items
        ):
            conn.close()
            raise HTTPException(
                status_code=403,
                detail=f"Discount exceeds your limit ({cashier['max_discount_pct']}%)",
            )

        now_dt = datetime.now()
        now_str = now_dt.strftime("%d/%m/%Y %I:%M %p")
        date_code = now_dt.strftime("%Y%m%d")

        subtotal = 0.0
        allocations = []

        for item in payload.items:
            if item.qty <= 0:
                conn.close()
                raise HTTPException(status_code=400, detail="Quantity must be greater than 0")
            if item.discount_pct < 0 or item.discount_pct > 100:
                conn.close()
                raise HTTPException(status_code=400, detail="Invalid item discount percentage")

            cur.execute("SELECT * FROM medicines WHERE id = ?;", (item.medicine_id,))
            med = cur.fetchone()
            if not med:
                conn.close()
                raise HTTPException(status_code=404, detail=f"Medicine #{item.medicine_id} not found")

            unit_price = (
                float(item.unit_price)
                if item.unit_price is not None
                else float(med["selling_price"])
            )
            if unit_price < float(med["min_selling_price"]):
                conn.close()
                raise HTTPException(
                    status_code=400,
                    detail=f"Price for {med['name']} cannot be below min selling price (Rs. {med['min_selling_price']})",
                )

            cur.execute(
                """
                SELECT * FROM batches
                WHERE medicine_id = ?
                  AND available_qty > 0
                  AND expiry_date > date('now')
                ORDER BY expiry_date ASC, id ASC;
                """,
                (item.medicine_id,),
            )
            batches = cur.fetchall()
            total_available = sum(int(b["available_qty"]) for b in batches)

            if total_available < item.qty:
                conn.close()
                raise HTTPException(
                    status_code=400,
                    detail=f"Insufficient sellable stock for {med['name']} (Available: {total_available}, Requested: {item.qty})",
                )

            remaining = item.qty
            for batch in batches:
                if remaining <= 0:
                    break
                take_qty = min(int(batch["available_qty"]), remaining)
                gross_total = round(take_qty * unit_price, 2)
                line_discount = round(gross_total * (item.discount_pct / 100.0), 2)
                line_total = round(gross_total - line_discount, 2)
                subtotal = round(subtotal + gross_total, 2)

                allocations.append(
                    {
                        "medicine_id": med["id"],
                        "medicine_name": med["name"],
                        "batch_id": batch["id"],
                        "batch_no": batch["batch_no"],
                        "expiry_date": batch["expiry_date"],
                        "qty": take_qty,
                        "unit_price": unit_price,
                        "discount_pct": item.discount_pct,
                        "discount_amount": line_discount,
                        "line_total": line_total,
                        "prev_qty": int(batch["available_qty"]),
                        "new_qty": int(batch["available_qty"]) - take_qty,
                    }
                )
                cur.execute(
                    "UPDATE batches SET available_qty = ? WHERE id = ?;",
                    (int(batch["available_qty"]) - take_qty, batch["id"]),
                )
                remaining -= take_qty

        item_discount_amount = round(sum(item["discount_amount"] for item in allocations), 2)
        invoice_discount_amount = round(
            (subtotal - item_discount_amount) * (payload.discount_pct / 100.0), 2
        )
        discount_amount = round(item_discount_amount + invoice_discount_amount, 2)
        net_total = round(
            sum(item["line_total"] for item in allocations) - invoice_discount_amount, 2
        )
        payment_method = payload.payment_method.upper()

        customer_row = None
        if payload.customer_id:
            cur.execute("SELECT * FROM customers WHERE id = ?;", (payload.customer_id,))
            customer_row = cur.fetchone()

        if payment_method == "CREDIT":
            if not payload.customer_id or not customer_row:
                conn.close()
                raise HTTPException(
                    status_code=400,
                    detail="Please select a registered customer for CREDIT (Udhaar) sales",
                )
            paid_amount = round(max(0.0, float(payload.paid_amount or 0.0)), 2)
            due_amount = round(max(0.0, net_total - paid_amount), 2)
            change_amount = 0.0

            current_bal = float(customer_row["current_balance"] or 0.0)
            credit_limit = float(customer_row["credit_limit"] or 0.0)
            if credit_limit > 0 and (current_bal + due_amount) > credit_limit:
                conn.close()
                raise HTTPException(
                    status_code=400,
                    detail=f"Credit limit exceeded for {customer_row['name']} (Limit: Rs. {credit_limit:.2f}, Current Due: Rs. {current_bal:.2f})",
                )
        else:
            paid_amount = round(
                float(payload.paid_amount) if payload.paid_amount and payload.paid_amount > 0 else net_total,
                2,
            )
            if paid_amount < net_total:
                conn.close()
                raise HTTPException(status_code=400, detail="Paid amount is less than net total")
            due_amount = 0.0
            change_amount = round(paid_amount - net_total, 2)

        cur.execute("SELECT COALESCE(MAX(id), 0) + 1 FROM sales;")
        next_sale_num = cur.fetchone()[0]
        invoice_no = f"INV-{date_code}-{next_sale_num:04d}"

        resolved_customer_name = (
            customer_row["name"]
            if customer_row
            else (payload.customer_name.strip() or "Walk-in Customer")
        )

        cur.execute(
            """
            INSERT INTO sales (
                invoice_no, created_at, cashier_username, customer_id, customer_name,
                payment_method, subtotal, discount_pct, discount_amount, tax_amount,
                net_total, paid_amount, due_amount, change_amount, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 'COMPLETED');
            """,
            (
                invoice_no,
                now_str,
                payload.cashier_username,
                payload.customer_id,
                resolved_customer_name,
                payment_method,
                subtotal,
                payload.discount_pct,
                discount_amount,
                net_total,
                paid_amount,
                due_amount,
                change_amount,
            ),
        )
        sale_id = cur.lastrowid

        for alloc in allocations:
            cur.execute(
                """
                INSERT INTO sale_items (
                    sale_id, medicine_id, batch_id, batch_no, expiry_date, qty,
                    unit_price, discount_pct, discount_amount, line_total
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                """,
                (
                    sale_id,
                    alloc["medicine_id"],
                    alloc["batch_id"],
                    alloc["batch_no"],
                    alloc["expiry_date"],
                    alloc["qty"],
                    alloc["unit_price"],
                    alloc["discount_pct"],
                    alloc["discount_amount"],
                    alloc["line_total"],
                ),
            )

            cur.execute(
                "UPDATE batches SET available_qty = ? WHERE id = ?;",
                (alloc["new_qty"], alloc["batch_id"]),
            )

            cur.execute(
                """
                INSERT INTO stock_movements (
                    created_at, medicine_id, batch_id, movement_type, previous_qty, change_qty, new_qty, reference, reason
                ) VALUES (?, ?, ?, 'SALE', ?, ?, ?, ?, 'POS Sale');
                """,
                (
                    now_str,
                    alloc["medicine_id"],
                    alloc["batch_id"],
                    alloc["prev_qty"],
                    -alloc["qty"],
                    alloc["new_qty"],
                    invoice_no,
                ),
            )

        if payload.customer_id and due_amount > 0:
            cur.execute(
                "UPDATE customers SET current_balance = COALESCE(current_balance, 0) + ? WHERE id = ?;",
                (due_amount, payload.customer_id),
            )

        cur.execute(
            """
            INSERT INTO audit_logs (created_at, username, action, entity, details)
            VALUES (?, ?, 'Create Sale', ?, ?);
            """,
            (
                now_str,
                payload.cashier_username,
                invoice_no,
                f"Total Rs. {net_total:.2f} via {payment_method}",
            ),
        )

        conn.commit()
        conn.close()

        return {
            "id": sale_id,
            "invoice_no": invoice_no,
            "created_at": now_str,
            "cashier_username": payload.cashier_username,
            "customer_name": resolved_customer_name,
            "payment_method": payment_method,
            "subtotal": subtotal,
            "discount_pct": payload.discount_pct,
            "discount_amount": discount_amount,
            "net_total": net_total,
            "paid_amount": paid_amount,
            "due_amount": due_amount,
            "change_amount": change_amount,
            "items": allocations,
        }
    except HTTPException:
        conn.close()
        raise
    except Exception as exc:
        conn.close()
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/sales")
def list_sales(search: str = Query(default="")):
    conn = get_connection()
    cur = conn.cursor()
    query = "SELECT * FROM sales WHERE 1=1"
    params = []
    if search.strip():
        like_q = f"%{search.strip()}%"
        query += " AND (invoice_no LIKE ? OR customer_name LIKE ?)"
        params.extend([like_q, like_q])
    query += " ORDER BY id DESC;"
    cur.execute(query, params)
    rows = [dict(r) for r in cur.fetchall()]
    conn.close()
    return rows


@app.get("/api/sales/{sale_id}")
def get_sale_detail(sale_id: int):
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("SELECT * FROM sales WHERE id = ?;", (sale_id,))
    sale = cur.fetchone()
    if not sale:
        conn.close()
        raise HTTPException(status_code=404, detail="Sale not found")

    cur.execute(
        """
        SELECT
            si.*,
            m.name AS medicine_name,
            m.strength,
            COALESCE((
                SELECT SUM(sr.return_qty)
                FROM sale_returns sr
                WHERE sr.sale_item_id = si.id
            ), 0) AS returned_qty
        FROM sale_items si
        JOIN medicines m ON si.medicine_id = m.id
        WHERE si.sale_id = ?;
        """,
        (sale_id,),
    )
    items = [dict(r) for r in cur.fetchall()]
    conn.close()

    result = dict(sale)
    result["items"] = items
    return result


@app.put("/api/sales/{sale_id}")
def update_sale(sale_id: int, payload: SaleCreate):
    if not payload.items:
        raise HTTPException(status_code=400, detail="Invoice must contain at least one item")
    if payload.discount_pct < 0 or payload.discount_pct > 100:
        raise HTTPException(status_code=400, detail="Invalid discount percentage")

    conn = get_connection()
    cur = conn.cursor()

    try:
        cur.execute("SELECT * FROM sales WHERE id = ?;", (sale_id,))
        sale = cur.fetchone()
        if not sale:
            raise HTTPException(status_code=404, detail="Sale invoice not found")

        cur.execute(
            "SELECT username, max_discount_pct FROM users WHERE username = ?;",
            (payload.cashier_username,),
        )
        cashier = cur.fetchone()
        if cashier:
            max_discount = float(cashier["max_discount_pct"])
            if payload.discount_pct > max_discount or any(
                item.discount_pct < 0 or item.discount_pct > max_discount
                for item in payload.items
            ):
                raise HTTPException(
                    status_code=403,
                    detail=f"Discount exceeds your limit ({max_discount}%)",
                )
        elif any(item.discount_pct < 0 or item.discount_pct > 100 for item in payload.items):
            raise HTTPException(status_code=400, detail="Invalid item discount percentage")

        cur.execute(
            """
            SELECT si.*,
                COALESCE((
                    SELECT SUM(sr.return_qty)
                    FROM sale_returns sr
                    WHERE sr.sale_item_id = si.id
                ), 0) AS returned_qty
            FROM sale_items si
            WHERE si.sale_id = ?;
            """,
            (sale_id,),
        )
        old_items = cur.fetchall()
        old_items_by_id = {int(item["id"]): item for item in old_items}
        returned_items = {
            item_id: item
            for item_id, item in old_items_by_id.items()
            if int(item["returned_qty"]) > 0
        }
        submitted_item_ids = [
            item.sale_item_id for item in payload.items if item.sale_item_id is not None
        ]
        if len(submitted_item_ids) != len(set(submitted_item_ids)):
            raise HTTPException(status_code=400, detail="Duplicate invoice item reference")
        if any(item_id not in old_items_by_id for item_id in submitted_item_ids):
            raise HTTPException(status_code=400, detail="Invoice item does not belong to this sale")
        if returned_items:
            if (
                abs(float(payload.discount_pct) - float(sale["discount_pct"] or 0)) > 0.000001
                or payload.customer_id != sale["customer_id"]
                or payload.payment_method.upper() != sale["payment_method"]
                or abs(float(payload.paid_amount or 0) - float(sale["paid_amount"] or 0)) > 0.01
            ):
                raise HTTPException(
                    status_code=400,
                    detail="Payment, customer, and invoice discount cannot be changed after an item return",
                )
            if not set(returned_items).issubset(set(submitted_item_ids)):
                raise HTTPException(
                    status_code=400,
                    detail="Returned invoice items must remain on the edited invoice",
                )

        now_str = datetime.now().strftime("%d/%m/%Y %I:%M %p")

        for old_item in old_items:
            restore_qty = int(old_item["qty"]) - int(old_item["returned_qty"])
            if not old_item["batch_id"] or restore_qty <= 0:
                continue
            cur.execute(
                "SELECT available_qty FROM batches WHERE id = ?;",
                (old_item["batch_id"],),
            )
            batch = cur.fetchone()
            if not batch:
                raise HTTPException(
                    status_code=409,
                    detail=f"Original stock batch for {old_item['batch_no']} no longer exists",
                )
            previous_qty = int(batch["available_qty"])
            new_qty = previous_qty + restore_qty
            cur.execute(
                "UPDATE batches SET available_qty = ? WHERE id = ?;",
                (new_qty, old_item["batch_id"]),
            )
            cur.execute(
                """
                INSERT INTO stock_movements (
                    created_at, medicine_id, batch_id, movement_type,
                    previous_qty, change_qty, new_qty, reference, reason
                ) VALUES (?, ?, ?, 'SALE_EDIT_RESTORE', ?, ?, ?, ?, ?);
                """,
                (
                    now_str,
                    old_item["medicine_id"],
                    old_item["batch_id"],
                    previous_qty,
                    restore_qty,
                    new_qty,
                    sale["invoice_no"],
                    "Invoice edit - restore previous allocation",
                ),
            )

        allocations = []
        subtotal = 0.0
        for item in payload.items:
            if item.qty <= 0:
                raise HTTPException(status_code=400, detail="Quantity must be greater than 0")
            if item.discount_pct < 0 or item.discount_pct > 100:
                raise HTTPException(status_code=400, detail="Invalid item discount percentage")

            cur.execute("SELECT * FROM medicines WHERE id = ?;", (item.medicine_id,))
            medicine = cur.fetchone()
            if not medicine:
                raise HTTPException(
                    status_code=404,
                    detail=f"Medicine #{item.medicine_id} not found",
                )

            unit_price = (
                float(item.unit_price)
                if item.unit_price is not None
                else float(medicine["selling_price"])
            )
            old_item = (
                old_items_by_id.get(item.sale_item_id)
                if item.sale_item_id is not None
                else None
            )
            returned_qty = int(old_item["returned_qty"]) if old_item else 0
            is_returned_item = returned_qty > 0
            if is_returned_item and (
                item.medicine_id != int(old_item["medicine_id"])
                or abs(unit_price - float(old_item["unit_price"])) > 0.000001
                or abs(float(item.discount_pct) - float(old_item["discount_pct"])) > 0.000001
                or item.qty < returned_qty
            ):
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Returned item {old_item['batch_no']} must keep its medicine, "
                        "price, and line discount, and its quantity cannot be below "
                        f"the {returned_qty} already returned"
                    ),
                )
            if unit_price < float(medicine["min_selling_price"]) and not (
                is_returned_item
                and abs(unit_price - float(old_item["unit_price"])) <= 0.000001
            ):
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Price for {medicine['name']} cannot be below min selling price "
                        f"(Rs. {medicine['min_selling_price']})"
                    ),
                )

            if is_returned_item:
                net_sold_qty = item.qty - returned_qty
                cur.execute("SELECT * FROM batches WHERE id = ?;", (old_item["batch_id"],))
                batch = cur.fetchone()
                if not batch:
                    raise HTTPException(
                        status_code=409,
                        detail=f"Original stock batch for {old_item['batch_no']} no longer exists",
                    )
                available_qty = int(batch["available_qty"])
                if net_sold_qty > available_qty:
                    raise HTTPException(
                        status_code=400,
                        detail=(
                            f"Insufficient stock in original batch {old_item['batch_no']} "
                            f"for the returned invoice item"
                        ),
                    )
                if (
                    net_sold_qty > int(old_item["qty"]) - returned_qty
                    and str(batch["expiry_date"]) <= date.today().isoformat()
                ):
                    raise HTTPException(
                        status_code=400,
                        detail=f"Cannot increase quantity from expired batch {old_item['batch_no']}",
                    )

                gross_total = round(item.qty * unit_price, 2)
                item_discount = round(gross_total * (item.discount_pct / 100.0), 2)
                subtotal = round(subtotal + gross_total, 2)
                new_qty = available_qty - net_sold_qty
                cur.execute(
                    "UPDATE batches SET available_qty = ? WHERE id = ?;",
                    (new_qty, old_item["batch_id"]),
                )
                if net_sold_qty:
                    cur.execute(
                        """
                        INSERT INTO stock_movements (
                            created_at, medicine_id, batch_id, movement_type,
                            previous_qty, change_qty, new_qty, reference, reason
                        ) VALUES (?, ?, ?, 'SALE_EDIT', ?, ?, ?, ?, ?);
                        """,
                        (
                            now_str,
                            old_item["medicine_id"],
                            old_item["batch_id"],
                            available_qty,
                            -net_sold_qty,
                            new_qty,
                            sale["invoice_no"],
                            "Returned invoice item edited",
                        ),
                    )
                allocations.append(
                    {
                        "sale_item_id": int(old_item["id"]),
                        "medicine_id": medicine["id"],
                        "medicine_name": medicine["name"],
                        "batch_id": old_item["batch_id"],
                        "batch_no": old_item["batch_no"],
                        "expiry_date": old_item["expiry_date"],
                        "qty": item.qty,
                        "unit_price": unit_price,
                        "discount_pct": item.discount_pct,
                        "discount_amount": item_discount,
                        "line_total": round(gross_total - item_discount, 2),
                        "prev_qty": available_qty,
                        "new_qty": new_qty,
                        "stock_movement_recorded": True,
                    }
                )
                continue

            cur.execute(
                """
                SELECT * FROM batches
                WHERE medicine_id = ?
                  AND available_qty > 0
                  AND expiry_date > date('now')
                ORDER BY expiry_date ASC, id ASC;
                """,
                (item.medicine_id,),
            )
            batches = cur.fetchall()
            total_available = sum(int(batch["available_qty"]) for batch in batches)
            if total_available < item.qty:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Insufficient sellable stock for {medicine['name']} "
                        f"(Available: {total_available}, Requested: {item.qty})"
                    ),
                )

            remaining = item.qty
            for batch in batches:
                if remaining <= 0:
                    break
                take_qty = min(int(batch["available_qty"]), remaining)
                gross_total = round(take_qty * unit_price, 2)
                item_discount = round(gross_total * (item.discount_pct / 100.0), 2)
                line_total = round(gross_total - item_discount, 2)
                subtotal = round(subtotal + gross_total, 2)
                allocations.append(
                    {
                        "sale_item_id": (
                            item.sale_item_id if remaining == item.qty else None
                        ),
                        "medicine_id": medicine["id"],
                        "medicine_name": medicine["name"],
                        "batch_id": batch["id"],
                        "batch_no": batch["batch_no"],
                        "expiry_date": batch["expiry_date"],
                        "qty": take_qty,
                        "unit_price": unit_price,
                        "discount_pct": item.discount_pct,
                        "discount_amount": item_discount,
                        "line_total": line_total,
                        "prev_qty": int(batch["available_qty"]),
                        "new_qty": int(batch["available_qty"]) - take_qty,
                    }
                )
                cur.execute(
                    "UPDATE batches SET available_qty = ? WHERE id = ?;",
                    (int(batch["available_qty"]) - take_qty, batch["id"]),
                )
                remaining -= take_qty

        item_discount_total = round(
            sum(allocation["discount_amount"] for allocation in allocations), 2
        )
        invoice_discount_total = round(
            (subtotal - item_discount_total) * (payload.discount_pct / 100.0), 2
        )
        discount_amount = round(item_discount_total + invoice_discount_total, 2)
        net_total = round(
            sum(allocation["line_total"] for allocation in allocations)
            - invoice_discount_total,
            2,
        )
        payment_method = payload.payment_method.upper()
        customer_row = None
        if payload.customer_id:
            cur.execute("SELECT * FROM customers WHERE id = ?;", (payload.customer_id,))
            customer_row = cur.fetchone()

        if returned_items:
            paid_amount = round(float(sale["paid_amount"] or 0.0), 2)
            if payment_method == "CREDIT":
                due_amount = round(
                    max(0.0, float(sale["due_amount"] or 0.0) + net_total - float(sale["net_total"])),
                    2,
                )
                change_amount = 0.0
                current_balance = float(customer_row["current_balance"] or 0.0)
                previous_due = float(sale["due_amount"] or 0.0)
                credit_limit = float(customer_row["credit_limit"] or 0.0)
                if credit_limit > 0 and current_balance - previous_due + due_amount > credit_limit:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Credit limit exceeded for {customer_row['name']}",
                    )
            else:
                if paid_amount < net_total:
                    raise HTTPException(
                        status_code=400,
                        detail="Edited invoice total cannot exceed the amount already paid",
                    )
                due_amount = 0.0
                change_amount = round(paid_amount - net_total, 2)
        elif payment_method == "CREDIT":
            if not payload.customer_id or not customer_row:
                raise HTTPException(
                    status_code=400,
                    detail="Please select a registered customer for CREDIT (Udhaar) sales",
                )
            paid_amount = round(max(0.0, float(payload.paid_amount or 0.0)), 2)
            due_amount = round(
                max(
                    0.0,
                    float(sale["due_amount"] or 0.0)
                    + net_total
                    - float(sale["net_total"])
                    - paid_amount
                    + float(sale["paid_amount"] or 0.0),
                ),
                2,
            )
            change_amount = 0.0
            current_balance = float(customer_row["current_balance"] or 0.0)
            if customer_row["id"] == sale["customer_id"]:
                current_balance -= float(sale["due_amount"] or 0.0)
            credit_limit = float(customer_row["credit_limit"] or 0.0)
            if credit_limit > 0 and current_balance + due_amount > credit_limit:
                raise HTTPException(
                    status_code=400,
                    detail=f"Credit limit exceeded for {customer_row['name']}",
                )
        else:
            paid_amount = round(
                float(payload.paid_amount)
                if payload.paid_amount and payload.paid_amount > 0
                else net_total,
                2,
            )
            if paid_amount < net_total:
                raise HTTPException(
                    status_code=400,
                    detail="Paid amount is less than the edited invoice total",
                )
            due_amount = 0.0
            change_amount = round(paid_amount - net_total, 2)

        if returned_items:
            balance_delta = due_amount - float(sale["due_amount"] or 0)
            if balance_delta:
                cur.execute(
                    """
                    UPDATE customers
                    SET current_balance = MAX(0, ROUND(COALESCE(current_balance, 0) + ?, 2))
                    WHERE id = ?;
                    """,
                    (balance_delta, sale["customer_id"]),
                )
        elif sale["customer_id"] and float(sale["due_amount"] or 0) > 0:
            cur.execute(
                """
                UPDATE customers
                SET current_balance = MAX(0, ROUND(COALESCE(current_balance, 0) - ?, 2))
                WHERE id = ?;
                """,
                (sale["due_amount"], sale["customer_id"]),
            )
        if not returned_items and customer_row and due_amount > 0:
            cur.execute(
                """
                UPDATE customers
                SET current_balance = COALESCE(current_balance, 0) + ?
                WHERE id = ?;
                """,
                (due_amount, customer_row["id"]),
            )

        retained_ids = [
            allocation["sale_item_id"]
            for allocation in allocations
            if allocation.get("sale_item_id") is not None
        ]
        if retained_ids:
            placeholders = ",".join("?" for _ in retained_ids)
            cur.execute(
                f"DELETE FROM sale_items WHERE sale_id = ? AND id NOT IN ({placeholders});",
                [sale_id, *retained_ids],
            )
        else:
            cur.execute("DELETE FROM sale_items WHERE sale_id = ?;", (sale_id,))
        for allocation in allocations:
            values = (
                allocation["medicine_id"],
                allocation["batch_id"],
                allocation["batch_no"],
                allocation["expiry_date"],
                allocation["qty"],
                allocation["unit_price"],
                allocation["discount_pct"],
                allocation["discount_amount"],
                allocation["line_total"],
            )
            if allocation.get("sale_item_id") is not None:
                cur.execute(
                    """
                    UPDATE sale_items
                    SET medicine_id = ?, batch_id = ?, batch_no = ?, expiry_date = ?,
                        qty = ?, unit_price = ?, discount_pct = ?, discount_amount = ?,
                        line_total = ?
                    WHERE id = ? AND sale_id = ?;
                    """,
                    (*values, allocation["sale_item_id"], sale_id),
                )
            else:
                cur.execute(
                    """
                    INSERT INTO sale_items (
                        sale_id, medicine_id, batch_id, batch_no, expiry_date, qty,
                        unit_price, discount_pct, discount_amount, line_total
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                    """,
                    (sale_id, *values),
                )
            if not allocation.get("stock_movement_recorded"):
                cur.execute(
                    """
                    INSERT INTO stock_movements (
                        created_at, medicine_id, batch_id, movement_type,
                        previous_qty, change_qty, new_qty, reference, reason
                    ) VALUES (?, ?, ?, 'SALE_EDIT', ?, ?, ?, ?, ?);
                    """,
                    (
                        now_str,
                        allocation["medicine_id"],
                        allocation["batch_id"],
                        allocation["prev_qty"],
                        -allocation["qty"],
                        allocation["new_qty"],
                        sale["invoice_no"],
                        "Invoice edited",
                    ),
                )

        customer_name = (
            customer_row["name"]
            if customer_row
            else (payload.customer_name.strip() or "Walk-in Customer")
        )
        cur.execute(
            """
            UPDATE sales
            SET cashier_username = ?, customer_id = ?, customer_name = ?,
                payment_method = ?, subtotal = ?, discount_pct = ?,
                discount_amount = ?, net_total = ?, paid_amount = ?,
                due_amount = ?, change_amount = ?
            WHERE id = ?;
            """,
            (
                payload.cashier_username,
                payload.customer_id,
                customer_name,
                payment_method,
                subtotal,
                payload.discount_pct,
                discount_amount,
                net_total,
                paid_amount,
                due_amount,
                change_amount,
                sale_id,
            ),
        )
        cur.execute(
            """
            INSERT INTO audit_logs (created_at, username, action, entity, details)
            VALUES (?, ?, 'Edit Sale', ?, ?);
            """,
            (
                now_str,
                payload.cashier_username,
                sale["invoice_no"],
                f"Updated invoice to Rs. {net_total:.2f} via {payment_method}",
            ),
        )

        conn.commit()
        return {
            "id": sale_id,
            "invoice_no": sale["invoice_no"],
            "created_at": sale["created_at"],
            "cashier_username": payload.cashier_username,
            "customer_name": customer_name,
            "payment_method": payment_method,
            "subtotal": subtotal,
            "discount_pct": payload.discount_pct,
            "discount_amount": discount_amount,
            "net_total": net_total,
            "paid_amount": paid_amount,
            "due_amount": due_amount,
            "change_amount": change_amount,
            "items": allocations,
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    finally:
        conn.close()


@app.delete("/api/sales/{sale_id}")
def delete_sale(sale_id: int, cashier_username: str = Query(default="admin")):
    conn = get_connection()
    cur = conn.cursor()

    try:
        cur.execute(
            "SELECT role FROM users WHERE username = ?;",
            (cashier_username,),
        )
        user = cur.fetchone()
        if not user or user["role"] != "ADMIN":
            raise HTTPException(status_code=403, detail="Only ADMIN users can delete invoices")

        cur.execute("SELECT * FROM sales WHERE id = ?;", (sale_id,))
        sale = cur.fetchone()
        if not sale:
            raise HTTPException(status_code=404, detail="Sale invoice not found")

        now_str = datetime.now().strftime("%d/%m/%Y %I:%M %p")

        cur.execute(
            """
            SELECT si.*,
                COALESCE((
                    SELECT SUM(sr.return_qty)
                    FROM sale_returns sr
                    WHERE sr.sale_item_id = si.id
                ), 0) AS returned_qty
            FROM sale_items si
            WHERE si.sale_id = ?;
            """,
            (sale_id,),
        )
        items = cur.fetchall()

        for item in items:
            restore_qty = int(item["qty"]) - int(item["returned_qty"])
            if restore_qty <= 0 or not item["batch_id"]:
                continue

            cur.execute(
                "SELECT available_qty FROM batches WHERE id = ?;",
                (item["batch_id"],),
            )
            batch = cur.fetchone()
            if not batch:
                raise HTTPException(
                    status_code=409,
                    detail=f"Stock batch {item['batch_no']} no longer exists",
                )

            previous_qty = int(batch["available_qty"])
            new_qty = previous_qty + restore_qty
            cur.execute(
                "UPDATE batches SET available_qty = ? WHERE id = ?;",
                (new_qty, item["batch_id"]),
            )
            cur.execute(
                """
                INSERT INTO stock_movements (
                    created_at, medicine_id, batch_id, movement_type,
                    previous_qty, change_qty, new_qty, reference, reason
                ) VALUES (?, ?, ?, 'SALE_DELETE_RESTORE', ?, ?, ?, ?, ?);
                """,
                (
                    now_str,
                    item["medicine_id"],
                    item["batch_id"],
                    previous_qty,
                    restore_qty,
                    new_qty,
                    sale["invoice_no"],
                    "Invoice deleted",
                ),
            )

        if sale["customer_id"] and float(sale["due_amount"] or 0) > 0:
            cur.execute(
                "UPDATE customers SET current_balance = MAX(0, COALESCE(current_balance, 0) - ?) WHERE id = ?;",
                (float(sale["due_amount"]), sale["customer_id"]),
            )

        cur.execute("DELETE FROM sale_returns WHERE sale_id = ?;", (sale_id,))
        cur.execute("DELETE FROM sale_items WHERE sale_id = ?;", (sale_id,))
        cur.execute("DELETE FROM sales WHERE id = ?;", (sale_id,))
        cur.execute(
            """
            INSERT INTO audit_logs (created_at, username, action, entity, details)
            VALUES (?, ?, 'Delete Sale', ?, ?);
            """,
            (
                now_str,
                cashier_username,
                sale["invoice_no"],
                f"Deleted invoice Rs. {float(sale['net_total'] or 0):.2f}",
            ),
        )

        conn.commit()
        return {
            "deleted": True,
            "invoice_no": sale["invoice_no"],
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    finally:
        conn.close()


@app.post("/api/sales/returns")
def create_sale_return(payload: SaleReturnCreate):
    if payload.return_qty <= 0:
        raise HTTPException(status_code=400, detail="Return quantity must be greater than 0")

    conn = get_connection()
    cur = conn.cursor()

    try:
        cur.execute("SELECT * FROM sales WHERE id = ?;", (payload.sale_id,))
        sale = cur.fetchone()
        if not sale:
            conn.close()
            raise HTTPException(status_code=404, detail="Sale invoice not found")

        cur.execute(
            "SELECT * FROM sale_items WHERE id = ? AND sale_id = ?;",
            (payload.sale_item_id, payload.sale_id),
        )
        sale_item = cur.fetchone()
        if not sale_item:
            conn.close()
            raise HTTPException(status_code=404, detail="Sale line item not found")

        cur.execute(
            "SELECT COALESCE(SUM(return_qty), 0) FROM sale_returns WHERE sale_item_id = ?;",
            (payload.sale_item_id,),
        )
        already_returned = int(cur.fetchone()[0])
        max_returnable = int(sale_item["qty"]) - already_returned

        if payload.return_qty > max_returnable:
            conn.close()
            raise HTTPException(
                status_code=400,
                detail=f"Cannot return {payload.return_qty}; maximum returnable is {max_returnable}",
            )

        now_str = datetime.now().strftime("%d/%m/%Y %I:%M %p")
        refund_amount = round(
            payload.return_qty
            * float(sale_item["line_total"])
            / int(sale_item["qty"])
            * (1 - float(sale["discount_pct"] or 0) / 100.0),
            2,
        )

        cur.execute(
            """
            INSERT INTO sale_returns (
                sale_id, sale_item_id, medicine_id, batch_id, return_qty, refund_amount, reason, created_at, processed_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (
                payload.sale_id,
                payload.sale_item_id,
                sale_item["medicine_id"],
                sale_item["batch_id"],
                payload.return_qty,
                refund_amount,
                payload.reason.strip() or "Customer return",
                now_str,
                payload.processed_by,
            ),
        )

        if sale_item["batch_id"]:
            cur.execute("SELECT available_qty FROM batches WHERE id = ?;", (sale_item["batch_id"],))
            batch_row = cur.fetchone()
            prev_qty = int(batch_row["available_qty"]) if batch_row else 0
            new_qty = prev_qty + payload.return_qty

            cur.execute(
                "UPDATE batches SET available_qty = ? WHERE id = ?;",
                (new_qty, sale_item["batch_id"]),
            )
            cur.execute(
                """
                INSERT INTO stock_movements (
                    created_at, medicine_id, batch_id, movement_type, previous_qty, change_qty, new_qty, reference, reason
                ) VALUES (?, ?, ?, 'RETURN', ?, ?, ?, ?, ?);
                """,
                (
                    now_str,
                    sale_item["medicine_id"],
                    sale_item["batch_id"],
                    prev_qty,
                    payload.return_qty,
                    new_qty,
                    sale["invoice_no"],
                    payload.reason.strip() or "Sales return",
                ),
            )

        if sale["customer_id"] and float(sale["due_amount"] or 0) > 0:
            reduce_due = min(float(sale["due_amount"]), refund_amount)
            cur.execute(
                "UPDATE sales SET due_amount = ROUND(due_amount - ?, 2) WHERE id = ?;",
                (reduce_due, payload.sale_id),
            )
            cur.execute(
                "UPDATE customers SET current_balance = MAX(0, ROUND(COALESCE(current_balance, 0) - ?, 2)) WHERE id = ?;",
                (reduce_due, sale["customer_id"]),
            )

        cur.execute(
            """
            INSERT INTO audit_logs (created_at, username, action, entity, details)
            VALUES (?, ?, 'Sales Return', ?, ?);
            """,
            (
                now_str,
                payload.processed_by,
                sale["invoice_no"],
                f"Returned {payload.return_qty} unit(s), Refund Rs. {refund_amount:.2f}",
            ),
        )

        conn.commit()
        conn.close()
        return {
            "status": "ok",
            "invoice_no": sale["invoice_no"],
            "returned_qty": payload.return_qty,
            "refund_amount": refund_amount,
        }
    except HTTPException:
        conn.close()
        raise
    except Exception as exc:
        conn.close()
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/customers")
def list_customers(search: str = Query(default="")):
    conn = get_connection()
    cur = conn.cursor()
    query = "SELECT * FROM customers WHERE is_active = 1"
    params = []
    if search.strip():
        like_q = f"%{search.strip()}%"
        query += " AND (name LIKE ? OR phone LIKE ?)"
        params.extend([like_q, like_q])
    query += " ORDER BY id DESC;"
    cur.execute(query, params)
    rows = [dict(r) for r in cur.fetchall()]
    conn.close()
    return rows


@app.get("/api/customers/{customer_id}/ledger")
def get_customer_ledger(customer_id: int):
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("SELECT * FROM customers WHERE id = ?;", (customer_id,))
    customer = cur.fetchone()
    if not customer:
        conn.close()
        raise HTTPException(status_code=404, detail="Customer not found")

    entries = []
    cur.execute(
        """
        SELECT id, invoice_no, created_at, net_total, paid_amount, payment_method
        FROM sales
        WHERE customer_id = ? AND status != 'CANCELLED';
        """,
        (customer_id,),
    )
    sale_rows = cur.fetchall()
    due_remaining = {}
    for sale in sale_rows:
        try:
            sort_at = datetime.strptime(sale["created_at"], "%d/%m/%Y %I:%M %p")
        except ValueError:
            sort_at = datetime.min
        due_remaining[int(sale["id"])] = max(
            0.0, round(float(sale["net_total"] or 0) - float(sale["paid_amount"] or 0), 2)
        )
        entries.append(
            {
                "created_at": sale["created_at"],
                "kind": "INVOICE",
                "description": f"Invoice {sale['invoice_no']}",
                "method": sale["payment_method"],
                "debit": round(float(sale["net_total"] or 0), 2),
                "credit": 0.0,
                "_sort_at": sort_at,
                "_sort_order": 0,
                "_sort_id": int(sale["id"]),
            }
        )
        paid_amount = round(float(sale["paid_amount"] or 0), 2)
        if paid_amount > 0:
            receipt_method = "CASH" if sale["payment_method"] == "CREDIT" else sale["payment_method"]
            entries.append(
                {
                    "created_at": sale["created_at"],
                    "kind": "PAYMENT",
                    "description": f"Paid with invoice {sale['invoice_no']}",
                    "method": receipt_method,
                    "debit": 0.0,
                    "credit": paid_amount,
                    "_sort_at": sort_at,
                    "_sort_order": 1,
                    "_sort_id": int(sale["id"]),
                }
            )

    cur.execute(
        """
        SELECT sr.id, sr.sale_id, sr.refund_amount, sr.reason, sr.created_at,
               s.invoice_no
        FROM sale_returns sr
        JOIN sales s ON s.id = sr.sale_id
        WHERE s.customer_id = ?
        ORDER BY sr.id;
        """,
        (customer_id,),
    )
    for sale_return in cur.fetchall():
        sale_id = int(sale_return["sale_id"])
        account_credit = min(
            float(sale_return["refund_amount"] or 0),
            due_remaining.get(sale_id, 0.0),
        )
        due_remaining[sale_id] = round(
            due_remaining.get(sale_id, 0.0) - account_credit, 2
        )
        if account_credit <= 0:
            continue
        try:
            sort_at = datetime.strptime(sale_return["created_at"], "%d/%m/%Y %I:%M %p")
        except ValueError:
            sort_at = datetime.min
        entries.append(
            {
                "created_at": sale_return["created_at"],
                "kind": "RETURN",
                "description": (
                    f"Return on invoice {sale_return['invoice_no']}"
                    + (f": {sale_return['reason']}" if sale_return["reason"] else "")
                ),
                "method": "ACCOUNT",
                "debit": 0.0,
                "credit": round(account_credit, 2),
                "_sort_at": sort_at,
                "_sort_order": 2,
                "_sort_id": int(sale_return["id"]),
            }
        )

    cur.execute(
        """
        SELECT id, amount, method, notes, created_at
        FROM customer_payments
        WHERE customer_id = ?;
        """,
        (customer_id,),
    )
    for payment in cur.fetchall():
        try:
            sort_at = datetime.strptime(payment["created_at"], "%d/%m/%Y %I:%M %p")
        except ValueError:
            sort_at = datetime.min
        entries.append(
            {
                "created_at": payment["created_at"],
                "kind": "PAYMENT",
                "description": payment["notes"] or "Customer payment",
                "method": payment["method"],
                "debit": 0.0,
                "credit": round(float(payment["amount"] or 0), 2),
                "_sort_at": sort_at,
                "_sort_order": 3,
                "_sort_id": int(payment["id"]),
            }
        )

    entries.sort(key=lambda entry: (entry["_sort_at"], entry["_sort_order"], entry["_sort_id"]))
    balance = 0.0
    for entry in entries:
        balance = round(balance + entry["debit"] - entry["credit"], 2)
        entry["balance"] = balance
        del entry["_sort_at"]
        del entry["_sort_order"]
        del entry["_sort_id"]

    conn.close()
    return {
        "customer": dict(customer),
        "current_balance": round(float(customer["current_balance"] or 0), 2),
        "entries": entries,
    }


@app.post("/api/customers")
def create_customer(payload: CustomerCreate):
    if not payload.name.strip():
        raise HTTPException(status_code=400, detail="Customer name is required")
    conn = get_connection()
    cur = conn.cursor()
    try:
        cur.execute(
            """
            INSERT INTO customers (name, phone, address, credit_limit, current_balance, is_active)
            VALUES (?, ?, ?, ?, 0.0, 1);
            """,
            (
                payload.name.strip(),
                payload.phone or "",
                payload.address or "",
                float(payload.credit_limit or 0.0),
            ),
        )
        conn.commit()
        cid = cur.lastrowid
        conn.close()
        return {"id": cid, "name": payload.name.strip()}
    except Exception as exc:
        conn.close()
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/customers/{customer_id}/payments")
def record_customer_payment(customer_id: int, payload: CustomerPaymentCreate):
    if payload.amount <= 0:
        raise HTTPException(status_code=400, detail="Payment amount must be greater than 0")

    conn = get_connection()
    cur = conn.cursor()
    try:
        cur.execute("SELECT * FROM customers WHERE id = ?;", (customer_id,))
        cust = cur.fetchone()
        if not cust:
            conn.close()
            raise HTTPException(status_code=404, detail="Customer not found")

        now_str = datetime.now().strftime("%d/%m/%Y %I:%M %p")
        current_bal = float(cust["current_balance"] or 0.0)
        if current_bal <= 0:
            raise HTTPException(status_code=400, detail="Customer has no outstanding balance")
        if float(payload.amount) > current_bal:
            raise HTTPException(
                status_code=400,
                detail=f"Payment exceeds outstanding balance (Rs. {current_bal:.2f})",
            )
        new_bal = round(current_bal - float(payload.amount), 2)

        unallocated_payment = float(payload.amount)
        cur.execute(
            """
            SELECT id, due_amount
            FROM sales
            WHERE customer_id = ? AND status != 'CANCELLED' AND due_amount > 0
            ORDER BY id ASC;
            """,
            (customer_id,),
        )
        for invoice in cur.fetchall():
            if unallocated_payment <= 0:
                break
            applied = min(unallocated_payment, float(invoice["due_amount"]))
            cur.execute(
                "UPDATE sales SET due_amount = ROUND(due_amount - ?, 2) WHERE id = ?;",
                (applied, invoice["id"]),
            )
            unallocated_payment = round(unallocated_payment - applied, 2)

        cur.execute(
            "UPDATE customers SET current_balance = ? WHERE id = ?;",
            (new_bal, customer_id),
        )
        cur.execute(
            """
            INSERT INTO customer_payments (customer_id, amount, method, notes, created_at, recorded_by)
            VALUES (?, ?, ?, ?, ?, ?);
            """,
            (
                customer_id,
                float(payload.amount),
                payload.method.upper(),
                payload.notes or "Udhaar recovery",
                now_str,
                payload.recorded_by,
            ),
        )
        cur.execute(
            """
            INSERT INTO audit_logs (created_at, username, action, entity, details)
            VALUES (?, ?, 'Customer Payment', ?, ?);
            """,
            (
                now_str,
                payload.recorded_by,
                cust["name"],
                f"Received Rs. {float(payload.amount):.2f} ({payload.method.upper()})",
            ),
        )

        conn.commit()
        conn.close()
        return {"id": customer_id, "current_balance": new_bal}
    except HTTPException:
        conn.close()
        raise
    except Exception as exc:
        conn.close()
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/suppliers")
def list_suppliers():
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("SELECT * FROM suppliers WHERE is_active = 1 ORDER BY id DESC;")
    rows = [dict(r) for r in cur.fetchall()]
    conn.close()
    return rows


@app.post("/api/suppliers")
def create_supplier(payload: SupplierCreate):
    if not payload.name.strip():
        raise HTTPException(status_code=400, detail="Supplier name is required")
    conn = get_connection()
    cur = conn.cursor()
    try:
        cur.execute(
            """
            INSERT INTO suppliers (name, contact_person, phone, address, balance, is_active)
            VALUES (?, ?, ?, ?, 0.0, 1);
            """,
            (
                payload.name.strip(),
                payload.contact_person or "",
                payload.phone or "",
                payload.address or "",
            ),
        )
        conn.commit()
        sid = cur.lastrowid
        conn.close()
        return {"id": sid, "name": payload.name.strip()}
    except Exception as exc:
        conn.close()
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/purchases")
def list_purchases():
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("SELECT * FROM purchases ORDER BY id DESC;")
    rows = [dict(r) for r in cur.fetchall()]
    conn.close()
    return rows


@app.post("/api/purchases")
def create_purchase(payload: PurchaseCreate):
    if not payload.items:
        raise HTTPException(status_code=400, detail="Add at least one medicine batch to purchase")

    conn = get_connection()
    cur = conn.cursor()

    try:
        now_dt = datetime.now()
        now_str = now_dt.strftime("%d/%m/%Y %I:%M %p")
        date_code = now_dt.strftime("%Y%m%d")

        supplier_row = None
        if payload.supplier_id:
            cur.execute("SELECT * FROM suppliers WHERE id = ?;", (payload.supplier_id,))
            supplier_row = cur.fetchone()

        resolved_supplier_name = (
            supplier_row["name"]
            if supplier_row
            else (payload.supplier_name.strip() or "General Distributor")
        )

        total_amount = 0.0
        prepared_items = []

        for item in payload.items:
            if item.qty <= 0 or item.unit_cost < 0:
                conn.close()
                raise HTTPException(status_code=400, detail="Invalid quantity or unit cost")
            if not item.batch_no.strip() or not item.expiry_date.strip():
                conn.close()
                raise HTTPException(
                    status_code=400, detail="Batch number and expiry date are required for every item"
                )

            cur.execute("SELECT * FROM medicines WHERE id = ?;", (item.medicine_id,))
            med = cur.fetchone()
            if not med:
                conn.close()
                raise HTTPException(status_code=404, detail=f"Medicine #{item.medicine_id} not found")

            sell_price = (
                float(item.selling_price)
                if item.selling_price is not None and item.selling_price > 0
                else float(med["selling_price"])
            )
            line_cost = round(item.qty * float(item.unit_cost), 2)
            total_amount = round(total_amount + line_cost, 2)

            prepared_items.append(
                {
                    "medicine_id": med["id"],
                    "medicine_name": med["name"],
                    "batch_no": item.batch_no.strip(),
                    "expiry_date": item.expiry_date.strip(),
                    "qty": int(item.qty),
                    "unit_cost": float(item.unit_cost),
                    "selling_price": sell_price,
                    "line_cost": line_cost,
                }
            )

        payment_status = payload.payment_status.upper()
        paid_amount = (
            round(float(payload.paid_amount), 2)
            if payment_status == "CREDIT"
            else total_amount
        )
        due_amount = round(max(0.0, total_amount - paid_amount), 2)

        cur.execute("SELECT COALESCE(MAX(id), 0) + 1 FROM purchases;")
        next_po_num = cur.fetchone()[0]
        po_no = f"PO-{date_code}-{next_po_num:04d}"

        cur.execute(
            """
            INSERT INTO purchases (
                po_no, invoice_ref, created_at, supplier_id, supplier_name,
                payment_status, total_amount, paid_amount, due_amount, created_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (
                po_no,
                payload.invoice_ref or "",
                now_str,
                payload.supplier_id,
                resolved_supplier_name,
                payment_status,
                total_amount,
                paid_amount,
                due_amount,
                payload.created_by,
            ),
        )
        purchase_id = cur.lastrowid

        for p_item in prepared_items:
            cur.execute(
                """
                INSERT INTO purchase_items (
                    purchase_id, medicine_id, batch_no, expiry_date, qty, unit_cost, selling_price, line_total
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);
                """,
                (
                    purchase_id,
                    p_item["medicine_id"],
                    p_item["batch_no"],
                    p_item["expiry_date"],
                    p_item["qty"],
                    p_item["unit_cost"],
                    p_item["selling_price"],
                    p_item["line_cost"],
                ),
            )

            cur.execute(
                """
                SELECT id, available_qty FROM batches
                WHERE medicine_id = ? AND batch_no = ? AND expiry_date = ?;
                """,
                (p_item["medicine_id"], p_item["batch_no"], p_item["expiry_date"]),
            )
            existing_batch = cur.fetchone()

            if existing_batch:
                batch_id = existing_batch["id"]
                prev_qty = int(existing_batch["available_qty"])
                new_qty = prev_qty + p_item["qty"]
                cur.execute(
                    "UPDATE batches SET available_qty = ?, unit_cost = ?, selling_price = ? WHERE id = ?;",
                    (new_qty, p_item["unit_cost"], p_item["selling_price"], batch_id),
                )
            else:
                prev_qty = 0
                new_qty = p_item["qty"]
                cur.execute(
                    """
                    INSERT INTO batches (
                        medicine_id, batch_no, expiry_date, available_qty, blocked_qty, unit_cost, selling_price
                    ) VALUES (?, ?, ?, ?, 0, ?, ?);
                    """,
                    (
                        p_item["medicine_id"],
                        p_item["batch_no"],
                        p_item["expiry_date"],
                        new_qty,
                        p_item["unit_cost"],
                        p_item["selling_price"],
                    ),
                )
                batch_id = cur.lastrowid

            cur.execute(
                """
                INSERT INTO stock_movements (
                    created_at, medicine_id, batch_id, movement_type, previous_qty, change_qty, new_qty, reference, reason
                ) VALUES (?, ?, ?, 'PURCHASE', ?, ?, ?, ?, ?);
                """,
                (
                    now_str,
                    p_item["medicine_id"],
                    batch_id,
                    prev_qty,
                    p_item["qty"],
                    new_qty,
                    po_no,
                    f"Purchase from {resolved_supplier_name}",
                ),
            )

            cur.execute(
                "UPDATE medicines SET default_purchase_price = ?, selling_price = ? WHERE id = ?;",
                (p_item["unit_cost"], p_item["selling_price"], p_item["medicine_id"]),
            )

        if payload.supplier_id and due_amount > 0:
            cur.execute(
                "UPDATE suppliers SET balance = COALESCE(balance, 0) + ? WHERE id = ?;",
                (due_amount, payload.supplier_id),
            )

        cur.execute(
            """
            INSERT INTO audit_logs (created_at, username, action, entity, details)
            VALUES (?, ?, 'Create Purchase', ?, ?);
            """,
            (
                now_str,
                payload.created_by,
                po_no,
                f"Supplier: {resolved_supplier_name}, Total Rs. {total_amount:.2f}",
            ),
        )

        conn.commit()
        conn.close()
        return {
            "id": purchase_id,
            "po_no": po_no,
            "supplier_name": resolved_supplier_name,
            "total_amount": total_amount,
            "due_amount": due_amount,
        }
    except HTTPException:
        conn.close()
        raise
    except Exception as exc:
        conn.close()
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/stock-movements")
def list_stock_movements(limit: int = Query(default=100, ge=1, le=500)):
    conn = get_connection()
    cur = conn.cursor()
    cur.execute(
        """
        SELECT
            sm.*,
            m.name AS medicine_name,
            m.strength,
            b.batch_no
        FROM stock_movements sm
        JOIN medicines m ON sm.medicine_id = m.id
        LEFT JOIN batches b ON sm.batch_id = b.id
        ORDER BY sm.id DESC
        LIMIT ?;
        """,
        (limit,),
    )
    rows = [dict(r) for r in cur.fetchall()]
    conn.close()
    return rows


@app.get("/api/audit-logs")
def list_audit_logs(limit: int = Query(default=100, ge=1, le=500)):
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?;", (limit,))
    rows = [dict(r) for r in cur.fetchall()]
    conn.close()
    return rows


@app.get("/api/expenses")
def list_expenses(limit: int = Query(default=100, ge=1, le=500)):
    conn = get_connection()
    ensure_expenses_and_settings_tables(conn)
    cur = conn.cursor()
    cur.execute("SELECT * FROM expenses ORDER BY id DESC LIMIT ?;", (limit,))
    rows = [dict(r) for r in cur.fetchall()]
    conn.close()
    return rows


@app.post("/api/expenses")
def create_expense(payload: ExpenseCreate):
    if not payload.category.strip():
        raise HTTPException(status_code=400, detail="Expense category is required")
    if payload.amount <= 0:
        raise HTTPException(status_code=400, detail="Expense amount must be greater than 0")

    conn = get_connection()
    ensure_expenses_and_settings_tables(conn)
    cur = conn.cursor()
    try:
        now_str = datetime.now().strftime("%d/%m/%Y %I:%M %p")
        cur.execute(
            """
            INSERT INTO expenses (created_at, category, amount, payment_method, notes, recorded_by)
            VALUES (?, ?, ?, ?, ?, ?);
            """,
            (
                now_str,
                payload.category.strip(),
                round(float(payload.amount), 2),
                payload.payment_method.upper(),
                payload.notes or "",
                payload.recorded_by,
            ),
        )
        exp_id = cur.lastrowid
        cur.execute(
            """
            INSERT INTO audit_logs (created_at, username, action, entity, details)
            VALUES (?, ?, 'Record Expense', ?, ?);
            """,
            (
                now_str,
                payload.recorded_by,
                payload.category.strip(),
                f"Rs. {float(payload.amount):.2f} ({payload.payment_method.upper()})",
            ),
        )
        conn.commit()
        conn.close()
        return {
            "id": exp_id,
            "category": payload.category.strip(),
            "amount": round(float(payload.amount), 2),
        }
    except Exception as exc:
        conn.close()
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/settings")
def get_settings():
    conn = get_connection()
    ensure_expenses_and_settings_tables(conn)
    cur = conn.cursor()
    cur.execute("SELECT * FROM pharmacy_settings WHERE id = 1;")
    row = cur.fetchone()
    cur.execute("SELECT username, full_name, role, max_discount_pct FROM users ORDER BY id ASC;")
    users = [dict(u) for u in cur.fetchall()]
    conn.close()

    settings_dict = dict(row) if row else {}
    settings_dict["db_path"] = str(DB_PATH)
    settings_dict["users"] = users
    return settings_dict


@app.put("/api/settings")
def update_settings(payload: PharmacySettingsUpdate):
    if not payload.pharmacy_name.strip():
        raise HTTPException(status_code=400, detail="Pharmacy name is required")
    conn = get_connection()
    ensure_expenses_and_settings_tables(conn)
    cur = conn.cursor()
    try:
        now_str = datetime.now().strftime("%d/%m/%Y %I:%M %p")
        cur.execute(
            """
            UPDATE pharmacy_settings
            SET pharmacy_name = ?, phone = ?, address = ?, receipt_footer = ?, near_expiry_days = ?
            WHERE id = 1;
            """,
            (
                payload.pharmacy_name.strip(),
                payload.phone or "",
                payload.address or "",
                payload.receipt_footer or "",
                max(1, int(payload.near_expiry_days or 90)),
            ),
        )
        cur.execute(
            """
            INSERT INTO audit_logs (created_at, username, action, entity, details)
            VALUES (?, ?, 'Update Settings', 'pharmacy_settings', ?);
            """,
            (now_str, payload.updated_by, f"Pharmacy: {payload.pharmacy_name.strip()}"),
        )
        conn.commit()
        conn.close()
        return {"status": "ok"}
    except Exception as exc:
        conn.close()
        raise HTTPException(status_code=400, detail=str(exc))


@app.put("/api/users/{username}/discount")
def update_user_discount(username: str, payload: DiscountLimitUpdate):
    if payload.max_discount_pct < 0 or payload.max_discount_pct > 100:
        raise HTTPException(status_code=400, detail="Discount limit must be between 0 and 100")
    conn = get_connection()
    cur = conn.cursor()
    try:
        now_str = datetime.now().strftime("%d/%m/%Y %I:%M %p")
        cur.execute(
            "UPDATE users SET max_discount_pct = ? WHERE username = ?;",
            (round(float(payload.max_discount_pct), 2), username),
        )
        if cur.rowcount == 0:
            conn.close()
            raise HTTPException(status_code=404, detail="User not found")
        cur.execute(
            """
            INSERT INTO audit_logs (created_at, username, action, entity, details)
            VALUES (?, ?, 'Update Discount Limit', ?, ?);
            """,
            (now_str, payload.updated_by, username, f"Max discount: {payload.max_discount_pct}%"),
        )
        conn.commit()
        conn.close()
        return {"status": "ok", "username": username, "max_discount_pct": payload.max_discount_pct}
    except HTTPException:
        conn.close()
        raise
    except Exception as exc:
        conn.close()
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/backup")
def create_database_backup(created_by: str = "admin"):
    try:
        backup_dir = os.path.join(os.path.dirname(str(DB_PATH)), "backups")
        os.makedirs(backup_dir, exist_ok=True)
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        backup_file = os.path.join(backup_dir, f"pharmacy_backup_{stamp}.db")
        shutil.copy2(str(DB_PATH), backup_file)

        conn = get_connection()
        cur = conn.cursor()
        now_str = datetime.now().strftime("%d/%m/%Y %I:%M %p")
        cur.execute(
            """
            INSERT INTO audit_logs (created_at, username, action, entity, details)
            VALUES (?, ?, 'Database Backup', 'sqlite', ?);
            """,
            (now_str, created_by, backup_file),
        )
        conn.commit()
        conn.close()
        return {"status": "ok", "backup_path": backup_file}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


if __name__ == "__main__":
    import uvicorn

    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    uvicorn.run(app, host=args.host, port=args.port)