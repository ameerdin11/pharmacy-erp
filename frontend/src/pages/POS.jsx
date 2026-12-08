import React, { useEffect, useRef, useState } from "react";
import {
    Search,
    Plus,
    Trash2,
    Receipt,
    CheckCircle2,
    Printer,
    ShoppingCart,
} from "lucide-react";

const API_BASE = "http://localhost:8000";

export default function POS({ user }) {
    const [medicines, setMedicines] = useState([]);
    const [search, setSearch] = useState("");
    const [cart, setCart] = useState([]);
    const [customers, setCustomers] = useState([]);
    const [customerId, setCustomerId] = useState("");
    const [customerName, setCustomerName] = useState("Walk-in Customer");
    const [paymentMethod, setPaymentMethod] = useState("CASH");
    const [discountValue, setDiscountValue] = useState("0");
    const [paidAmount, setPaidAmount] = useState("");
    const [error, setError] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [lastReceipt, setLastReceipt] = useState(null);

    const searchInputRef = useRef(null);
    const checkoutFormRef = useRef(null);
    const discountInputRef = useRef(null);
    const paidAmountRef = useRef(null);
    const quantityRefs = useRef([]);
    const unitPriceRefs = useRef([]);
    const readyToSaveRef = useRef(false);
    const [activeMedicineIndex, setActiveMedicineIndex] = useState(0);

    const loadMedicines = async () => {
        const params = new URLSearchParams();
        if (search.trim()) params.append("search", search.trim());
        const res = await fetch(`${API_BASE}/api/medicines?${params.toString()}`);
        if (res.ok) {
            setMedicines(await res.json());
            setActiveMedicineIndex(0);
        }
    };

    const loadCustomers = async () => {
        const res = await fetch(`${API_BASE}/api/customers`);
        if (!res.ok) throw new Error("Could not load customer accounts.");
        setCustomers(await res.json());
    };

    useEffect(() => {
        loadMedicines();
    }, [search]);

    useEffect(() => {
        loadCustomers().catch((err) => setError(err.message));
    }, []);

    useEffect(() => {
        searchInputRef.current?.focus();
    }, []);

    const addToCart = (med) => {
        setError("");
        readyToSaveRef.current = false;
        if (Number(med.sellable_stock) <= 0) {
            setError(`${med.name} has no sellable stock (expired or out of stock).`);
            return;
        }

        const existingIndex = cart.findIndex((item) => item.medicine_id === med.id);
        const rowIndex = existingIndex >= 0 ? existingIndex : cart.length;
        if (existingIndex >= 0) {
            const existing = cart[existingIndex];
            if (existing.qty + 1 > Number(med.sellable_stock)) {
                    setError(`Only ${med.sellable_stock} ${med.unit}(s) available for ${med.name}.`);
                    return;
            }
            setCart((prev) =>
                prev.map((item) =>
                    item.medicine_id === med.id ? { ...item, qty: item.qty + 1 } : item
                )
            );
        } else {
            setCart((prev) => [
                ...prev,
                {
                    medicine_id: med.id,
                    name: med.name,
                    strength: med.strength,
                    unit: med.unit,
                    unit_price: Number(med.selling_price),
                    sellable_stock: Number(med.sellable_stock),
                    qty: 1,
                },
            ]);
        }
        setSearch("");
        window.setTimeout(() => unitPriceRefs.current[rowIndex]?.focus(), 0);
    };

    const removeFromCart = (medicineId) => {
        setCart((prev) => prev.filter((item) => item.medicine_id !== medicineId));
    };

    const updateCartItem = (medicineId, updates) => {
        setCart((prev) =>
            prev.map((item) =>
                item.medicine_id === medicineId ? { ...item, ...updates } : item
            )
        );
    };

    const subtotal = cart.reduce(
        (sum, item) => sum + item.qty * item.unit_price,
        0
    );
    const discountAmount = Math.max(0, Number(discountValue || 0));
    const netTotal = Math.max(0, subtotal - discountAmount);
    const discPctNum = subtotal > 0 ? (discountAmount / subtotal) * 100 : 0;
    const numericPaid =
        paidAmount === "" ? (paymentMethod === "CREDIT" ? 0 : netTotal) : Number(paidAmount);
    const changeAmount =
        paymentMethod === "CREDIT" ? 0 : Math.max(0, numericPaid - netTotal);

    useEffect(() => {
        const onKeyDown = (event) => {
            if (event.key === "F4") {
                event.preventDefault();
                discountInputRef.current?.focus();
            } else if (event.key === "F12") {
                event.preventDefault();
                checkoutFormRef.current?.requestSubmit();
            } else if (event.key === "Escape") {
                setCart([]);
                setLastReceipt(null);
                setError("");
                setDiscountValue("0");
                setPaidAmount("");
                readyToSaveRef.current = false;
                searchInputRef.current?.focus();
            }
        };
        const onCloseInvoice = () => {
            setCart([]);
            setLastReceipt(null);
            setError("");
            setDiscountValue("0");
            setPaidAmount("");
            setSearch("");
            readyToSaveRef.current = false;
        };
        window.addEventListener("keydown", onKeyDown);
        window.addEventListener("pos:close-invoice", onCloseInvoice);
        return () => {
            window.removeEventListener("keydown", onKeyDown);
            window.removeEventListener("pos:close-invoice", onCloseInvoice);
        };
    }, [cart.length]);

    const handleCheckout = async (e) => {
        e.preventDefault();
        setError("");

        if (cart.length === 0) {
            setError("Please add at least one medicine to the cart.");
            return;
        }

        if (!Number.isFinite(Number(discountValue)) || Number(discountValue) < 0) {
            setError("Enter a valid invoice discount amount.");
            return;
        }

        if (discountAmount > subtotal) {
            setError("Discount cannot be greater than the invoice total.");
            return;
        }

        if (discPctNum > Number(user.max_discount_pct)) {
            setError(`Your maximum allowed discount is ${user.max_discount_pct}%.`);
            return;
        }

        if (paymentMethod === "CREDIT" && !customerId) {
            setError("Select a registered customer before creating a credit invoice.");
            return;
        }

        if (paymentMethod !== "CREDIT" && numericPaid < netTotal) {
            setError("Paid amount cannot be less than net total.");
            return;
        }

        setSubmitting(true);
        try {
            const res = await fetch(`${API_BASE}/api/sales`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    cashier_username: user.username,
                    customer_name: customerName || "Walk-in Customer",
                    customer_id: customerId ? Number(customerId) : null,
                    payment_method: paymentMethod,
                    discount_pct: discPctNum,
                    paid_amount: numericPaid,
                    items: cart.map((item) => ({
                        medicine_id: item.medicine_id,
                        qty: item.qty,
                        unit_price: item.unit_price,
                        discount_pct: 0,
                    })),
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.detail || "Failed to complete sale");
            } else {
                setLastReceipt(data);
                setCart([]);
                setDiscountValue("0");
                setPaidAmount("");
                readyToSaveRef.current = false;
                loadMedicines();
                try {
                    await loadCustomers();
                } catch {
                    setError("Invoice saved, but customer balances could not be refreshed.");
                }
            }
        } catch {
            setError("Network error while creating sale.");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Medicine Search & Quick Pick */}
            <div className="lg:col-span-7 space-y-4">
                <div className="bg-white p-4 rounded-xl border border-slate-200">
                    <div className="flex items-center justify-between mb-3">
                        <div>
                            <h1 className="text-lg font-bold text-slate-900">POS / New Sale (F2)</h1>
                            <p className="text-xs text-slate-500">
                                FEFO automatically deducts earliest-expiring non-expired batches.
                            </p>
                        </div>
                        <span className="text-[11px] px-2.5 py-1 rounded-md bg-teal-50 text-teal-700 font-semibold border border-teal-200">
                            FEFO Active
                        </span>
                    </div>

                    <div className="relative">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                        <input
                            ref={searchInputRef}
                            type="text"
                            value={search}
                            onChange={(e) => {
                                readyToSaveRef.current = false;
                                setSearch(e.target.value);
                            }}
                            onKeyDown={(e) => {
                                if (e.key === "ArrowDown" && medicines.length > 0) {
                                    e.preventDefault();
                                    setActiveMedicineIndex((index) =>
                                        Math.min(index + 1, medicines.length - 1)
                                    );
                                } else if (e.key === "ArrowUp" && medicines.length > 0) {
                                    e.preventDefault();
                                    setActiveMedicineIndex((index) => Math.max(index - 1, 0));
                                } else if (
                                    e.key === "Enter" &&
                                    search.trim() === "" &&
                                    readyToSaveRef.current &&
                                    cart.length > 0
                                ) {
                                    e.preventDefault();
                                    readyToSaveRef.current = false;
                                    checkoutFormRef.current?.requestSubmit();
                                } else if (
                                    (e.key === "Enter" || e.key === "ArrowRight") &&
                                    medicines[activeMedicineIndex]
                                ) {
                                    e.preventDefault();
                                    addToCart(medicines[activeMedicineIndex]);
                                }
                            }}
                            placeholder="Search medicine by name, generic, or code..."
                            className="w-full pl-10 pr-3 py-2.5 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
                        />
                    </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase">
                                <th className="py-3 px-4">Medicine</th>
                                <th className="py-3 px-4">Sellable</th>
                                <th className="py-3 px-4">Price</th>
                                <th className="py-3 px-4 text-right">Action</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                            {medicines.length === 0 ? (
                                <tr>
                                    <td colSpan={4} className="py-8 text-center text-slate-400">
                                        No matching medicines found.
                                    </td>
                                </tr>
                            ) : (
                                medicines.map((med, index) => {
                                    const available = Number(med.sellable_stock || 0);
                                    return (
                                        <tr
                                            key={med.id}
                                            className={index === activeMedicineIndex ? "bg-teal-50" : "hover:bg-slate-50/80"}
                                        >
                                            <td className="py-3 px-4">
                                                <div className="font-semibold text-slate-900">
                                                    {med.name}{" "}
                                                    <span className="font-normal text-slate-500">{med.strength}</span>
                                                </div>
                                                <div className="text-[11px] text-slate-400">
                                                    {med.code} {med.next_expiry ? `• Next Exp: ${med.next_expiry}` : ""}
                                                </div>
                                            </td>
                                            <td className="py-3 px-4">
                                                <span
                                                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${available > 0
                                                        ? "bg-emerald-100 text-emerald-800"
                                                        : "bg-red-100 text-red-700"
                                                        }`}
                                                >
                                                    {available} {med.unit}
                                                </span>
                                            </td>
                                            <td className="py-3 px-4 font-semibold text-slate-900">
                                                Rs. {Number(med.selling_price).toFixed(2)}
                                            </td>
                                            <td className="py-3 px-4 text-right">
                                                <button
                                                    type="button"
                                                    disabled={available <= 0}
                                                    onClick={() => addToCart(med)}
                                                    className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white font-semibold text-xs inline-flex items-center gap-1"
                                                >
                                                    <Plus className="w-3.5 h-3.5" /> Add
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Right: Cart & Checkout */}
            <div className="lg:col-span-5 space-y-4">
                <form
                    ref={checkoutFormRef}
                    onSubmit={handleCheckout}
                    className="bg-white p-5 rounded-xl border border-slate-200 space-y-4"
                >
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                        <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                            <ShoppingCart className="w-4 h-4 text-teal-600" />
                            Current Bill ({cart.reduce((s, i) => s + i.qty, 0)} items)
                        </div>
                        {cart.length > 0 && (
                            <button
                                type="button"
                                onClick={() => {
                                    setCart([]);
                                    readyToSaveRef.current = false;
                                    searchInputRef.current?.focus();
                                }}
                                className="text-xs text-red-600 hover:underline"
                            >
                                Clear Cart
                            </button>
                        )}
                    </div>

                    {error && (
                        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                            {error}
                        </div>
                    )}

                    <div className="overflow-x-auto">
                        {cart.length === 0 ? (
                            <div className="py-8 text-center text-xs text-slate-400">
                                Cart is empty. Search for a medicine, then press Enter.
                            </div>
                        ) : (
                            <table className="w-full min-w-[470px] text-left text-xs">
                                <thead>
                                    <tr className="text-[10px] uppercase text-slate-500 border-b">
                                        <th className="py-2 pr-2">Item</th>
                                        <th className="py-2 px-1">Qty</th>
                                        <th className="py-2 px-1">Sell rate</th>
                                        <th className="py-2 px-1 text-right">Total</th>
                                        <th className="py-2 pl-1"></th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {cart.map((item, index) => {
                                        const lineTotal = item.qty * item.unit_price;
                                        return (
                                            <tr key={item.medicine_id}>
                                                <td className="py-2 pr-2 font-semibold text-slate-900">
                                                    {item.name}
                                                    <div className="text-[10px] text-slate-400">{item.strength}</div>
                                                </td>
                                                <td className="py-2 px-1">
                                                    <input
                                                        ref={(node) => {
                                                            quantityRefs.current[index] = node;
                                                        }}
                                                        type="number"
                                                        min="1"
                                                        max={item.sellable_stock}
                                                        value={item.qty}
                                                        onChange={(e) =>
                                                            updateCartItem(item.medicine_id, {
                                                                qty: Math.max(1, Number(e.target.value) || 1),
                                                            })
                                                        }
                                                        onKeyDown={(e) => {
                                                            if (e.key === "Enter" || e.key === "ArrowRight") {
                                                                e.preventDefault();
                                                                unitPriceRefs.current[index]?.focus();
                                                            }
                                                        }}
                                                        className="w-14 px-1.5 py-1.5 border border-slate-300 rounded"
                                                    />
                                                </td>
                                                <td className="py-2 px-1">
                                                    <input
                                                        ref={(node) => {
                                                            unitPriceRefs.current[index] = node;
                                                        }}
                                                        type="number"
                                                        min="0"
                                                        step="0.01"
                                                        value={item.unit_price}
                                                        onChange={(e) =>
                                                            updateCartItem(item.medicine_id, {
                                                                unit_price: Number(e.target.value) || 0,
                                                            })
                                                        }
                                                        onKeyDown={(e) => {
                                                            if (e.key === "ArrowRight") {
                                                                e.preventDefault();
                                                                discountInputRef.current?.focus();
                                                            } else if (e.key === "Enter") {
                                                                e.preventDefault();
                                                                setSearch("");
                                                                searchInputRef.current?.focus();
                                                                readyToSaveRef.current = true;
                                                            }
                                                        }}
                                                        className="w-24 px-1.5 py-1.5 border border-slate-300 rounded"
                                                    />
                                                </td>
                                                <td className="py-2 px-1 text-right font-semibold">
                                                    Rs. {lineTotal.toFixed(2)}
                                                </td>
                                                <td className="py-2 pl-1 text-right">
                                                    <button
                                                        type="button"
                                                        onClick={() => removeFromCart(item.medicine_id)}
                                                        aria-label={`Remove ${item.name}`}
                                                        className="text-slate-400 hover:text-red-600 p-1"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        )}
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100 text-xs">
                        <div>
                            <label className="block font-semibold text-slate-600 mb-1">Customer account</label>
                            <select
                                value={customerId}
                                onChange={(e) => {
                                    const nextId = e.target.value;
                                    setCustomerId(nextId);
                                    const customer = customers.find((item) => String(item.id) === nextId);
                                    setCustomerName(customer ? customer.name : "Walk-in Customer");
                                }}
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                            >
                                <option value="">Walk-in / no account</option>
                                {customers.map((customer) => (
                                    <option key={customer.id} value={customer.id}>
                                        {customer.name} — Due Rs. {Number(customer.current_balance || 0).toFixed(2)}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block font-semibold text-slate-600 mb-1">Payment Method</label>
                            <select
                                value={paymentMethod}
                                onChange={(e) => setPaymentMethod(e.target.value)}
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                            >
                                <option value="CASH">CASH</option>
                                <option value="CARD">CARD</option>
                                <option value="CREDIT">CREDIT / Khata</option>
                            </select>
                        </div>
                        <div>
                            <label className="block font-semibold text-slate-600 mb-1">
                                Invoice discount amount (Rs., max {user.max_discount_pct}%)
                            </label>
                            <input
                                ref={discountInputRef}
                                type="number"
                                min="0"
                                max={subtotal}
                                step="0.01"
                                value={discountValue}
                                onChange={(e) => setDiscountValue(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                        e.preventDefault();
                                        paidAmountRef.current?.focus();
                                    }
                                }}
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                            />
                        </div>
                        <div>
                            <label className="block font-semibold text-slate-600 mb-1">
                                {paymentMethod === "CREDIT" ? "Cash paid now (optional)" : "Paid amount"}
                            </label>
                            <input
                                ref={paidAmountRef}
                                type="number"
                                min="0"
                                step="0.01"
                                value={paidAmount}
                                onChange={(e) => setPaidAmount(e.target.value)}
                                placeholder={paymentMethod === "CREDIT" ? "0.00" : netTotal.toFixed(2)}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                        e.preventDefault();
                                        checkoutFormRef.current?.requestSubmit();
                                    }
                                }}
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                            />
                        </div>
                    </div>

                    <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-1.5 text-xs">
                        <div className="flex justify-between text-slate-600">
                            <span>Grand total</span>
                            <span>Rs. {subtotal.toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between text-slate-600">
                            <span>Discount</span>
                            <span>- Rs. {discountAmount.toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between text-sm font-bold text-slate-900 pt-1.5 border-t border-slate-200">
                            <span>Payable amount</span>
                            <span className="text-teal-700">Rs. {netTotal.toFixed(2)}</span>
                        </div>
                        {paymentMethod === "CREDIT" ? (
                            <div className="flex justify-between font-semibold text-red-600">
                                <span>Remaining on account</span>
                                <span>Rs. {Math.max(0, netTotal - numericPaid).toFixed(2)}</span>
                            </div>
                        ) : (
                            <div className="flex justify-between text-slate-600">
                                <span>Change</span>
                                <span>Rs. {changeAmount.toFixed(2)}</span>
                            </div>
                        )}
                    </div>

                    <button
                        type="submit"
                        disabled={submitting || cart.length === 0}
                        className="w-full py-2.5 px-4 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2"
                    >
                        <Receipt className="w-4 h-4" />
                        {submitting ? "Processing Sale..." : "Save Invoice (F12)"}
                    </button>
                </form>

                {/* Receipt Preview Card */}
                {lastReceipt && (
                    <div className="bg-white p-5 rounded-xl border border-emerald-200 shadow-sm space-y-3 text-xs">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1.5 text-emerald-700 font-bold">
                                <CheckCircle2 className="w-4 h-4" />
                                Sale Completed — {lastReceipt.invoice_no}
                            </div>
                            <button
                                type="button"
                                onClick={() => window.print()}
                                className="px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1"
                            >
                                <Printer className="w-3.5 h-3.5" /> Print
                            </button>
                        </div>

                        <div className="text-[11px] text-slate-500 flex justify-between">
                            <span>Customer: {lastReceipt.customer_name}</span>
                            <span>{lastReceipt.created_at}</span>
                        </div>

                        <div className="border-t border-b border-dashed border-slate-300 py-2 space-y-1">
                            {lastReceipt.items.map((it, idx) => (
                                <div key={idx} className="flex justify-between">
                                    <span>
                                        {it.medicine_name} <span className="text-slate-400">[{it.batch_no}]</span> x
                                        {it.qty}
                                    </span>
                                    <span className="font-semibold">Rs. {it.line_total.toFixed(2)}</span>
                                </div>
                            ))}
                        </div>

                        <div className="flex justify-between font-bold text-slate-900">
                            <span>Grand total</span>
                            <span>Rs. {Number(lastReceipt.subtotal || 0).toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between text-slate-600">
                            <span>Discount</span>
                            <span>- Rs. {Number(lastReceipt.discount_amount || 0).toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between font-bold text-slate-900 border-t border-slate-200 pt-1">
                            <span>Payable ({lastReceipt.payment_method})</span>
                            <span>Rs. {Number(lastReceipt.net_total).toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between text-slate-600">
                            <span>Paid</span>
                            <span>Rs. {Number(lastReceipt.paid_amount || 0).toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between font-bold text-red-600">
                            <span>Remaining on account</span>
                            <span>Rs. {Number(lastReceipt.due_amount || 0).toFixed(2)}</span>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}