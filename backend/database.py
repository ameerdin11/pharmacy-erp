import os
import sqlite3
from pathlib import Path

def get_db_path() -> Path:
    appdata = os.getenv("APPDATA") or str(Path.home())
    db_dir = Path(appdata) / "PharmacyERP"
    db_dir.mkdir(parents=True, exist_ok=True)
    return db_dir / "pharmacy.db"

DB_PATH = get_db_path()

def get_connection():
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def table_columns(cur, table_name):
    cur.execute(f'PRAGMA table_info("{table_name}")')
    return {row["name"]: row for row in cur.fetchall()}


def migrate_database_schema(cur):
    customer_cols = table_columns(cur, "customers")
    if customer_cols and (
        "current_balance" not in customer_cols
        or "code" not in customer_cols
        or customer_cols["code"]["notnull"] == 1
    ):
        cur.execute("PRAGMA foreign_keys = OFF;")
        cur.execute("""
            CREATE TABLE customers_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                code TEXT UNIQUE,
                name TEXT NOT NULL,
                phone TEXT UNIQUE,
                email TEXT,
                address TEXT,
                customer_type TEXT DEFAULT 'Regular',
                discount_pct REAL DEFAULT 0,
                credit_limit REAL DEFAULT 0,
                current_balance REAL DEFAULT 0,
                outstanding_balance REAL DEFAULT 0,
                is_active INTEGER DEFAULT 1
            );
        """)
        balance_expression = (
            "COALESCE(current_balance, 0)"
            if "current_balance" in customer_cols
            else "COALESCE(outstanding_balance, 0)"
        )
        cur.execute(f"""
            INSERT INTO customers_new (
                id, code, name, phone, email, address, customer_type, discount_pct,
                credit_limit, current_balance, outstanding_balance, is_active
            )
            SELECT
                id,
                COALESCE(NULLIF(code, ''), 'CUST-' || printf('%04d', id)),
                name,
                NULLIF(phone, ''),
                COALESCE(email, ''),
                COALESCE(address, ''),
                COALESCE(customer_type, 'Regular'),
                COALESCE(discount_pct, 0),
                COALESCE(credit_limit, 0),
                {balance_expression},
                COALESCE(outstanding_balance, 0),
                COALESCE(is_active, 1)
            FROM customers;
        """)
        cur.execute("DROP TABLE customers;")
        cur.execute("ALTER TABLE customers_new RENAME TO customers;")
        cur.execute("PRAGMA foreign_keys = ON;")

    sale_cols = table_columns(cur, "sales")
    required_sale_cols = {
        "cashier_username", "customer_name", "payment_method", "discount_pct",
        "discount_amount", "tax_amount", "net_total", "due_amount",
        "change_amount", "status",
    }
    if sale_cols and not required_sale_cols.issubset(set(sale_cols)):
        cur.execute("PRAGMA foreign_keys = OFF;")
        cur.execute("""
            CREATE TABLE sales_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                invoice_no TEXT UNIQUE NOT NULL,
                created_at TEXT NOT NULL,
                cashier_username TEXT NOT NULL DEFAULT 'admin',
                customer_id INTEGER REFERENCES customers(id),
                customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',
                payment_method TEXT NOT NULL DEFAULT 'CASH',
                subtotal REAL NOT NULL,
                discount_pct REAL NOT NULL DEFAULT 0,
                discount_amount REAL NOT NULL DEFAULT 0,
                tax_amount REAL NOT NULL DEFAULT 0,
                net_total REAL NOT NULL,
                paid_amount REAL NOT NULL,
                due_amount REAL NOT NULL DEFAULT 0,
                change_amount REAL NOT NULL DEFAULT 0,
                status TEXT NOT NULL DEFAULT 'COMPLETED'
            );
        """)
        cur.execute("""
            INSERT INTO sales_new (
                id, invoice_no, created_at, cashier_username, customer_id,
                customer_name, payment_method, subtotal, discount_pct,
                discount_amount, tax_amount, net_total, paid_amount,
                due_amount, change_amount, status
            )
            SELECT
                s.id,
                s.invoice_no,
                s.created_at,
                COALESCE(u.username, 'admin'),
                s.customer_id,
                COALESCE(c.name, 'Walk-in Customer'),
                CASE
                    WHEN UPPER(COALESCE(s.payment_status, 'PAID')) IN ('CASH', 'CARD', 'CREDIT')
                        THEN UPPER(s.payment_status)
                    ELSE 'CASH'
                END,
                s.subtotal,
                COALESCE(s.invoice_discount, 0),
                COALESCE(s.invoice_discount, 0),
                COALESCE(s.tax_total, 0),
                COALESCE(s.grand_total, s.subtotal),
                s.paid_amount,
                COALESCE(s.credit_amount, 0),
                0,
                'COMPLETED'
            FROM sales s
            LEFT JOIN users u ON u.id = s.cashier_id
            LEFT JOIN customers c ON c.id = s.customer_id;
        """)
        cur.execute("DROP TABLE sales;")
        cur.execute("ALTER TABLE sales_new RENAME TO sales;")
        cur.execute("PRAGMA foreign_keys = ON;")

    item_cols = table_columns(cur, "sale_items")
    if item_cols and ("batch_no" not in item_cols or "expiry_date" not in item_cols):
        cur.execute("PRAGMA foreign_keys = OFF;")
        cur.execute("""
            CREATE TABLE sale_items_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sale_id INTEGER NOT NULL REFERENCES sales(id),
                medicine_id INTEGER NOT NULL REFERENCES medicines(id),
                batch_id INTEGER REFERENCES batches(id),
                batch_no TEXT,
                expiry_date TEXT,
                qty INTEGER NOT NULL,
                unit_price REAL NOT NULL,
                discount_pct REAL NOT NULL DEFAULT 0,
                discount_amount REAL NOT NULL DEFAULT 0,
                line_total REAL NOT NULL
            );
        """)
        cur.execute("""
            INSERT INTO sale_items_new (
                    id, sale_id, medicine_id, batch_id, batch_no, expiry_date,
                    qty, unit_price, discount_pct, discount_amount, line_total
            )
            SELECT
                si.id,
                si.sale_id,
                si.medicine_id,
                si.batch_id,
                b.batch_no,
                b.expiry_date,
                si.qty,
                COALESCE(si.unit_price, si.unit_cost),
                0,
                0,
                si.line_total
            FROM sale_items si
            LEFT JOIN batches b ON b.id = si.batch_id;
        """)
        cur.execute("DROP TABLE sale_items;")
        cur.execute("ALTER TABLE sale_items_new RENAME TO sale_items;")
        cur.execute("PRAGMA foreign_keys = ON;")

    cur.executescript("""
    CREATE TABLE IF NOT EXISTS suppliers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        contact_person TEXT,
        phone TEXT UNIQUE,
        address TEXT,
        balance REAL NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS purchases (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        po_no TEXT UNIQUE NOT NULL,
        invoice_ref TEXT,
        created_at TEXT NOT NULL,
        supplier_id INTEGER REFERENCES suppliers(id),
        supplier_name TEXT NOT NULL,
        payment_status TEXT NOT NULL CHECK(payment_status IN ('PAID', 'CREDIT')),
        total_amount REAL NOT NULL,
        paid_amount REAL NOT NULL DEFAULT 0,
        due_amount REAL NOT NULL DEFAULT 0,
        created_by TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS purchase_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        purchase_id INTEGER NOT NULL REFERENCES purchases(id),
        medicine_id INTEGER NOT NULL REFERENCES medicines(id),
        batch_no TEXT NOT NULL,
        expiry_date TEXT NOT NULL,
        qty INTEGER NOT NULL,
        unit_cost REAL NOT NULL,
        selling_price REAL,
        line_total REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customer_payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_id INTEGER NOT NULL REFERENCES customers(id),
        amount REAL NOT NULL,
        method TEXT NOT NULL,
        notes TEXT,
        created_at TEXT NOT NULL,
        recorded_by TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sale_returns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sale_id INTEGER NOT NULL REFERENCES sales(id),
        sale_item_id INTEGER NOT NULL REFERENCES sale_items(id),
        medicine_id INTEGER NOT NULL REFERENCES medicines(id),
        batch_id INTEGER REFERENCES batches(id),
        return_qty INTEGER NOT NULL,
        refund_amount REAL NOT NULL,
        reason TEXT,
        created_at TEXT NOT NULL,
        processed_by TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at TEXT NOT NULL,
        category TEXT NOT NULL,
        amount REAL NOT NULL,
        payment_method TEXT NOT NULL DEFAULT 'CASH',
        notes TEXT,
        recorded_by TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pharmacy_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        pharmacy_name TEXT NOT NULL,
        phone TEXT,
        address TEXT,
        receipt_footer TEXT,
        near_expiry_days INTEGER NOT NULL DEFAULT 90
    );
    """)

def init_db():
    conn = get_connection()
    cur = conn.cursor()

    cur.executescript("""
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        full_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('ADMIN', 'PHARMACIST', 'CASHIER')),
        max_discount_pct REAL NOT NULL DEFAULT 5.0,
        is_active INTEGER NOT NULL DEFAULT 1,
        failed_attempts INTEGER NOT NULL DEFAULT 0,
        locked_until TEXT,
        last_login TEXT
    );

    CREATE TABLE IF NOT EXISTS company_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        pharmacy_name TEXT NOT NULL DEFAULT 'RAZT MEDICOS & VTTNARY',
        tagline TEXT DEFAULT 'Your Health, Our Priority',
        phone TEXT DEFAULT '+92 300 0000000',
        email TEXT DEFAULT '',
        ntn TEXT DEFAULT '',
        drug_license_no TEXT DEFAULT 'DSL-0001',
        address TEXT DEFAULT 'Main Bazaar Road',
        currency TEXT DEFAULT 'PKR'
    );

    CREATE TABLE IF NOT EXISTS categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE NOT NULL,
        description TEXT,
        is_active INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS manufacturers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE NOT NULL,
        contact_person TEXT,
        phone TEXT,
        country TEXT DEFAULT 'Pakistan',
        is_active INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS medicines (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        generic_name TEXT,
        brand_name TEXT,
        strength TEXT,
        category_id INTEGER REFERENCES categories(id),
        manufacturer_id INTEGER REFERENCES manufacturers(id),
        dosage_form TEXT DEFAULT 'Tablet',
        pack_size TEXT DEFAULT '10x10',
        unit TEXT DEFAULT 'Tablet',
        default_purchase_price REAL NOT NULL DEFAULT 0,
        selling_price REAL NOT NULL,
        mrp REAL NOT NULL,
        min_selling_price REAL NOT NULL,
        default_discount_pct REAL DEFAULT 0,
        tax_rate REAL DEFAULT 0,
        min_stock_level INTEGER DEFAULT 10,
        reorder_qty INTEGER DEFAULT 50,
        storage_location TEXT,
        rx_required INTEGER DEFAULT 0,
        is_active INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS batches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        medicine_id INTEGER NOT NULL REFERENCES medicines(id),
        batch_no TEXT NOT NULL,
        mfg_date TEXT,
        expiry_date TEXT NOT NULL,
        available_qty INTEGER NOT NULL DEFAULT 0 CHECK(available_qty >= 0),
        blocked_qty INTEGER NOT NULL DEFAULT 0 CHECK(blocked_qty >= 0),
        unit_cost REAL NOT NULL,
        selling_price REAL NOT NULL,
        supplier_id INTEGER,
        UNIQUE(medicine_id, batch_no)
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at TEXT NOT NULL,
        medicine_id INTEGER NOT NULL REFERENCES medicines(id),
        batch_id INTEGER NOT NULL REFERENCES batches(id),
        movement_type TEXT NOT NULL,
        previous_qty INTEGER NOT NULL,
        change_qty INTEGER NOT NULL,
        new_qty INTEGER NOT NULL,
        reference TEXT,
        reason TEXT,
        user_id INTEGER REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS customers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        phone TEXT UNIQUE,
        email TEXT,
        address TEXT,
        customer_type TEXT DEFAULT 'Regular',
        discount_pct REAL DEFAULT 0,
        credit_limit REAL DEFAULT 0,
        outstanding_balance REAL DEFAULT 0,
        is_active INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS sales (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        invoice_no TEXT UNIQUE NOT NULL,
        created_at TEXT NOT NULL,
        customer_id INTEGER REFERENCES customers(id),
        cashier_id INTEGER NOT NULL REFERENCES users(id),
        subtotal REAL NOT NULL,
        item_discount_total REAL DEFAULT 0,
        invoice_discount REAL DEFAULT 0,
        tax_total REAL DEFAULT 0,
        grand_total REAL NOT NULL,
        paid_amount REAL NOT NULL,
        credit_amount REAL DEFAULT 0,
        payment_status TEXT NOT NULL CHECK(payment_status IN ('PAID', 'PARTIAL', 'CREDIT')),
        payment_methods_json TEXT
    );

    CREATE TABLE IF NOT EXISTS sale_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sale_id INTEGER NOT NULL REFERENCES sales(id),
        medicine_id INTEGER NOT NULL REFERENCES medicines(id),
        batch_id INTEGER NOT NULL REFERENCES batches(id),
        qty INTEGER NOT NULL,
        unit_cost REAL NOT NULL,
        unit_price REAL NOT NULL,
        discount_amount REAL DEFAULT 0,
        tax_amount REAL DEFAULT 0,
        line_total REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at TEXT NOT NULL,
        username TEXT NOT NULL,
        action TEXT NOT NULL,
        entity TEXT,
        details TEXT
    );
    """)

    cur.execute("INSERT OR IGNORE INTO company_settings (id) VALUES (1);")

    default_cats = [
        "Tablets", "Capsules", "Syrups", "Injections", "Drops",
        "Creams", "Ointments", "Eye Drops", "Ear Drops", "Vitamins",
        "Medical Devices", "Surgical Items", "Other"
    ]
    for cat in default_cats:
        cur.execute("INSERT OR IGNORE INTO categories (name) VALUES (?);", (cat,))

    migrate_database_schema(cur)
    item_cols = table_columns(cur, "sale_items")
    if "discount_pct" not in item_cols:
        cur.execute("ALTER TABLE sale_items ADD COLUMN discount_pct REAL NOT NULL DEFAULT 0;")
    if "discount_amount" not in item_cols:
        cur.execute("ALTER TABLE sale_items ADD COLUMN discount_amount REAL NOT NULL DEFAULT 0;")
    conn.commit()
    conn.close()