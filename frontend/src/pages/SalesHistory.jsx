import React, { useEffect, useState } from "react";
import { Search, RotateCcw, Eye, CheckCircle2, Edit3, Plus, Save, X, Trash2 } from "lucide-react";

const API_BASE = "http://localhost:8000";

export default function SalesHistory({ user }) {
    const [sales, setSales] = useState([]);
    const [medicines, setMedicines] = useState([]);
    const [search, setSearch] = useState("");
    const [selectedSale, setSelectedSale] = useState(null);
    const [isEditing, setIsEditing] = useState(false);
    const [editItems, setEditItems] = useState([]);
    const [editDiscountAmount, setEditDiscountAmount] = useState("0");
    const [editPaidAmount, setEditPaidAmount] = useState("");
    const [editCustomerName, setEditCustomerName] = useState("");
    const [editPaymentMethod, setEditPaymentMethod] = useState("CASH");
    const [savingEdit, setSavingEdit] = useState(false);
    const [deletingSaleId, setDeletingSaleId] = useState(null);
    const [returnQty, setReturnQty] = useState({});
    const [returnReason, setReturnReason] = useState("Customer return");
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    const salesByDay = sales.reduce((groups, sale) => {
        const day = String(sale.created_at || "Unknown date").split(" ")[0];
        if (!groups[day]) groups[day] = [];
        groups[day].push(sale);
        return groups;
    }, {});

    const loadSales = async () => {
        const params = new URLSearchParams();
        if (search.trim()) params.append("search", search.trim());
        const res = await fetch(`${API_BASE}/api/sales?${params.toString()}`);
        if (res.ok) setSales(await res.json());
    };

    const openSaleDetail = async (saleId) => {
        setError("");
        setMessage("");
        setIsEditing(false);
        const res = await fetch(`${API_BASE}/api/sales/${saleId}`);
        if (res.ok) {
            const data = await res.json();
            setSelectedSale(data);
        } else {
            setError("Could not load invoice details.");
        }
    };

    useEffect(() => {
        loadSales();
    }, [search]);

    useEffect(() => {
        fetch(`${API_BASE}/api/medicines`)
            .then((res) => (res.ok ? res.json() : []))
            .then(setMedicines)
            .catch(() => setMedicines([]));
    }, []);

    const startEditing = () => {
        if (!selectedSale) return;
        setEditItems(
            (selectedSale.items || []).map((item, index) => ({
                key: `${item.id}-${index}`,
                sale_item_id: Number(item.id),
                returned_qty: Number(item.returned_qty || 0),
                batch_no: item.batch_no,
                medicine_id: Number(item.medicine_id),
                qty: Number(item.qty),
                unit_price: Number(item.unit_price),
                discount_pct: Number(item.discount_pct || 0),
            }))
        );
        const lineDiscountAmount = (selectedSale.items || []).reduce(
            (sum, item) => sum + Number(item.discount_amount || 0),
            0
        );
        setEditDiscountAmount(
            String(Math.max(0, Number(selectedSale.discount_amount || 0) - lineDiscountAmount))
        );
        setEditPaidAmount(String(selectedSale.paid_amount || 0));
        setEditCustomerName(selectedSale.customer_name || "");
        setEditPaymentMethod(selectedSale.payment_method || "CASH");
        setIsEditing(true);
        setError("");
        setMessage("");
    };

    const updateEditItem = (key, updates) => {
        setEditItems((prev) =>
            prev.map((item) => (item.key === key ? { ...item, ...updates } : item))
        );
    };

    const addEditItem = () => {
        const medicine = medicines.find((item) => Number(item.sellable_stock) > 0);
        if (!medicine) {
            setError("There is no sellable stock to add to this invoice.");
            return;
        }
        setEditItems((prev) => [
            ...prev,
            {
                key: `new-${Date.now()}`,
                medicine_id: Number(medicine.id),
                qty: 1,
                unit_price: Number(medicine.selling_price),
                discount_pct: 0,
            },
        ]);
    };

    const saveSaleEdits = async () => {
        if (!selectedSale) return;
        setError("");
        setMessage("");
        setSavingEdit(true);
        try {
            const res = await fetch(`${API_BASE}/api/sales/${selectedSale.id}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    cashier_username: user.username,
                    customer_id: selectedSale.customer_id,
                    customer_name: editCustomerName,
                    payment_method: editPaymentMethod,
                    discount_pct: editInvoiceDiscountPct,
                    paid_amount: Number(editPaidAmount || 0),
                    items: editItems.map((item) => ({
                        sale_item_id: item.sale_item_id,
                        medicine_id: Number(item.medicine_id),
                        qty: Number(item.qty),
                        unit_price: Number(item.unit_price),
                        discount_pct: Number(item.discount_pct || 0),
                    })),
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.detail || "Failed to update invoice.");
                return;
            }
            setIsEditing(false);
            await openSaleDetail(selectedSale.id);
            await loadSales();
            setMessage(`Invoice ${data.invoice_no} updated. Stock and totals were recalculated.`);
        } catch {
            setError("Network error while updating invoice.");
        } finally {
            setSavingEdit(false);
        }
    };

    const deleteSale = async (sale) => {
        if (!sale) return;
        if (!window.confirm(`Delete invoice ${sale.invoice_no}? This will restore its unsold stock and remove the invoice permanently.`)) {
            return;
        }

        setError("");
        setMessage("");
        setDeletingSaleId(sale.id);
        try {
            const res = await fetch(
                `${API_BASE}/api/sales/${sale.id}?cashier_username=${encodeURIComponent(user.username)}`,
                { method: "DELETE" }
            );
            const data = await res.json();
            if (!res.ok) {
                setError(data.detail || "Failed to delete invoice.");
                return;
            }
            if (selectedSale?.id === sale.id) setSelectedSale(null);
            setIsEditing(false);
            await loadSales();
            setMessage(`Invoice ${data.invoice_no} deleted. Stock was restored.`);
        } catch {
            setError("Network error while deleting invoice.");
        } finally {
            setDeletingSaleId(null);
        }
    };

    const handleReturnItem = async (saleItemId) => {
        if (!selectedSale) return;
        setError("");
        setMessage("");
        const qty = Number(returnQty[saleItemId] || 0);
        if (qty <= 0) {
            setError("Enter a valid return quantity.");
            return;
        }

        try {
            const res = await fetch(`${API_BASE}/api/sales/returns`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    sale_id: selectedSale.id,
                    sale_item_id: saleItemId,
                    return_qty: qty,
                    reason: returnReason,
                    processed_by: user.username,
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.detail || "Return failed");
            } else {
                setMessage(`Returned ${data.returned_qty} unit(s) — Refund Rs. ${Number(data.refund_amount).toFixed(2)}`);
                setReturnQty((prev) => ({ ...prev, [saleItemId]: "" }));
                await openSaleDetail(selectedSale.id);
                await loadSales();
            }
        } catch {
            setError("Network error while processing return.");
        }
    };

    const editSubtotal = editItems.reduce(
        (sum, item) => sum + Number(item.qty || 0) * Number(item.unit_price || 0),
        0
    );
    const editItemDiscount = editItems.reduce(
        (sum, item) =>
            sum +
            (Number(item.qty || 0) *
                Number(item.unit_price || 0) *
                Number(item.discount_pct || 0)) /
                100,
        0
    );
    const editInvoiceDiscount =
        Math.max(0, Number(editDiscountAmount || 0));
    const editInvoiceDiscountPct =
        editSubtotal > editItemDiscount
            ? (editInvoiceDiscount / (editSubtotal - editItemDiscount)) * 100
            : 0;
    const editNetTotal = Math.max(0, editSubtotal - editItemDiscount - editInvoiceDiscount);
    const hasReturns = Boolean(
        selectedSale?.items?.some((item) => Number(item.returned_qty || 0) > 0)
    );

    return (
        <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-4">
                <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h1 className="text-lg font-bold text-slate-900">Sales History & Returns</h1>
                        <p className="text-xs text-slate-500">
                            All invoices grouped by day. Open an invoice to edit it or process a return.
                        </p>
                    </div>
                    <div className="relative w-64">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Invoice no or customer..."
                            className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-xs"
                        />
                    </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase">
                                <th className="py-3 px-4">Invoice</th>
                                <th className="py-3 px-4">Customer</th>
                                <th className="py-3 px-4">Method</th>
                                <th className="py-3 px-4">Net Total</th>
                                <th className="py-3 px-4 text-right">Details</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                            {sales.length === 0 ? (
                                <tr>
                                    <td colSpan={5} className="py-8 text-center text-slate-400">
                                        No sales invoices found yet.
                                    </td>
                                </tr>
                            ) : (
                                Object.entries(salesByDay).flatMap(([day, daySales]) => [
                                    <tr key={`day-${day}`} className="bg-slate-50 border-y border-slate-200">
                                        <td colSpan={5} className="py-2.5 px-4">
                                            <div className="flex items-center justify-between">
                                                <span className="font-bold text-slate-800">
                                                    {day} <span className="font-normal text-slate-500">({daySales.length} invoices)</span>
                                                </span>
                                                <span className="font-bold text-slate-700">
                                                    Day total: Rs. {daySales.reduce((sum, sale) => sum + Number(sale.net_total || 0), 0).toFixed(2)}
                                                </span>
                                            </div>
                                        </td>
                                    </tr>,
                                    ...daySales.map((s) => (
                                        <tr key={s.id} className="hover:bg-slate-50">
                                            <td className="py-3 px-4">
                                                <div className="font-mono font-semibold text-slate-900">{s.invoice_no}</div>
                                                <div className="text-[11px] text-slate-400">{s.created_at}</div>
                                            </td>
                                            <td className="py-3 px-4 text-slate-700">{s.customer_name}</td>
                                            <td className="py-3 px-4">
                                                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-semibold">
                                                    {s.payment_method}
                                                </span>
                                            </td>
                                            <td className="py-3 px-4 font-bold text-slate-900">
                                                Rs. {Number(s.net_total).toFixed(2)}
                                            </td>
                                            <td className="py-3 px-4 text-right">
                                                <div className="inline-flex items-center justify-end gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => openSaleDetail(s.id)}
                                                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold inline-flex items-center gap-1"
                                                    >
                                                        <Eye className="w-3.5 h-3.5" /> View
                                                    </button>
                                                    {user.role === "ADMIN" && (
                                                        <button
                                                            type="button"
                                                            disabled={deletingSaleId === s.id}
                                                            onClick={() => deleteSale(s)}
                                                            className="px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                                                        >
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                            {deletingSaleId === s.id ? "Deleting..." : "Delete"}
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    )),
                                ])
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Right: Invoice Items & Return Action */}
            <div className="lg:col-span-5">
                <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                        <h2 className="text-sm font-bold text-slate-900">
                            {selectedSale ? `Invoice ${selectedSale.invoice_no}` : "Select an Invoice"}
                        </h2>
                        {selectedSale && !isEditing && (
                            <div className="inline-flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={startEditing}
                                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold inline-flex items-center gap-1"
                                >
                                    <Edit3 className="w-3.5 h-3.5" /> Edit
                                </button>
                                {user.role === "ADMIN" && (
                                    <button
                                        type="button"
                                        disabled={deletingSaleId === selectedSale.id}
                                        onClick={() => deleteSale(selectedSale)}
                                        className="px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                                    >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        {deletingSaleId === selectedSale.id ? "Deleting..." : "Delete"}
                                    </button>
                                )}
                            </div>
                        )}
                        {selectedSale && isEditing && (
                            <button
                                type="button"
                                onClick={() => setIsEditing(false)}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold inline-flex items-center gap-1"
                            >
                                <X className="w-3.5 h-3.5" /> Cancel
                            </button>
                        )}
                    </div>

                    {message && (
                        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>{message}</span>
                        </div>
                    )}

                    {error && (
                        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                            {error}
                        </div>
                    )}

                    {!selectedSale ? (
                        <p className="text-xs text-slate-400 py-8 text-center">
                            Click &quot;View&quot; on any invoice to see batch items or process a return.
                        </p>
                    ) : isEditing ? (
                        <div className="space-y-4 text-xs">
                            {hasReturns && (
                                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800">
                                    Returned lines stay linked to their return records. Their medicine, price,
                                    line discount, and invoice discount cannot change; quantities cannot be
                                    lower than units already returned.
                                </div>
                            )}
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block font-semibold text-slate-600 mb-1">Customer</label>
                                    <input
                                        value={editCustomerName}
                                        onChange={(e) => setEditCustomerName(e.target.value)}
                                        disabled={Boolean(selectedSale.customer_id)}
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
                                    />
                                </div>
                                <div>
                                    <label className="block font-semibold text-slate-600 mb-1">Payment method</label>
                                    <select
                                        value={editPaymentMethod}
                                        onChange={(e) => setEditPaymentMethod(e.target.value)}
                                        disabled={hasReturns}
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                                    >
                                        <option value="CASH">CASH</option>
                                        <option value="CARD">CARD</option>
                                        {selectedSale.customer_id && <option value="CREDIT">CREDIT</option>}
                                    </select>
                                </div>
                            </div>

                            <div className="overflow-x-auto border-y border-slate-100">
                                <table className="w-full min-w-[620px] text-left">
                                    <thead>
                                        <tr className="text-[10px] uppercase text-slate-500 border-b">
                                            <th className="py-2 pr-2">Item</th>
                                            <th className="py-2 px-1">Qty</th>
                                            <th className="py-2 px-1">Sell rate</th>
                                            <th className="py-2 px-1">Discount %</th>
                                            <th className="py-2 px-1 text-right">Total</th>
                                            <th className="py-2 pl-1"></th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {editItems.map((item) => {
                                            const selectedMedicine = medicines.find(
                                                (medicine) => Number(medicine.id) === Number(item.medicine_id)
                                            );
                                            const lineGross =
                                                Number(item.qty || 0) * Number(item.unit_price || 0);
                                            const lineTotal =
                                                lineGross *
                                                (1 - Number(item.discount_pct || 0) / 100);
                                            return (
                                                <tr key={item.key}>
                                                    <td className="py-2 pr-2">
                                                        <select
                                                            value={item.medicine_id}
                                                            disabled={Number(item.returned_qty || 0) > 0}
                                                            onChange={(e) => {
                                                                const medicine = medicines.find(
                                                                    (entry) => Number(entry.id) === Number(e.target.value)
                                                                );
                                                                updateEditItem(item.key, {
                                                                    medicine_id: Number(e.target.value),
                                                                    unit_price: Number(medicine?.selling_price || 0),
                                                                });
                                                            }}
                                                            className="w-40 px-2 py-1.5 border border-slate-300 rounded"
                                                        >
                                                            {medicines.map((medicine) => (
                                                                <option key={medicine.id} value={medicine.id}>
                                                                    {medicine.name}
                                                                </option>
                                                            ))}
                                                            {!selectedMedicine && (
                                                                <option value={item.medicine_id}>
                                                                    Medicine #{item.medicine_id}
                                                                </option>
                                                            )}
                                                        </select>
                                                    </td>
                                                    <td className="py-2 px-1">
                                                        <input
                                                            type="number"
                                                            min={Math.max(1, Number(item.returned_qty || 0))}
                                                            value={item.qty}
                                                            onChange={(e) =>
                                                                updateEditItem(item.key, {
                                                                    qty: Number(e.target.value) || 0,
                                                                })
                                                            }
                                                            className="w-14 px-1.5 py-1.5 border border-slate-300 rounded"
                                                        />
                                                    </td>
                                                    <td className="py-2 px-1">
                                                        <input
                                                            type="number"
                                                            min="0"
                                                            step="0.01"
                                                            value={item.unit_price}
                                                            disabled={Number(item.returned_qty || 0) > 0}
                                                            onChange={(e) =>
                                                                updateEditItem(item.key, {
                                                                    unit_price: Number(e.target.value) || 0,
                                                                })
                                                            }
                                                            className="w-24 px-1.5 py-1.5 border border-slate-300 rounded"
                                                        />
                                                    </td>
                                                    <td className="py-2 px-1">
                                                        <input
                                                            type="number"
                                                            min="0"
                                                            max={user.max_discount_pct}
                                                            step="0.1"
                                                            value={item.discount_pct}
                                                            disabled={Number(item.returned_qty || 0) > 0}
                                                            onChange={(e) =>
                                                                updateEditItem(item.key, {
                                                                    discount_pct: Number(e.target.value) || 0,
                                                                })
                                                            }
                                                            className="w-20 px-1.5 py-1.5 border border-slate-300 rounded"
                                                        />
                                                    </td>
                                                    <td className="py-2 px-1 text-right font-semibold">
                                                        Rs. {lineTotal.toFixed(2)}
                                                    </td>
                                                    <td className="py-2 pl-1 text-right">
                                                        <button
                                                            type="button"
                                                            disabled={Number(item.returned_qty || 0) > 0}
                                                            onClick={() =>
                                                                setEditItems((prev) =>
                                                                    prev.filter((entry) => entry.key !== item.key)
                                                                )
                                                            }
                                                            aria-label="Remove item"
                                                            className="text-slate-400 hover:text-red-600"
                                                        >
                                                            <X className="w-3.5 h-3.5" />
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            <button
                                type="button"
                                onClick={addEditItem}
                                className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1"
                            >
                                <Plus className="w-3.5 h-3.5" /> Add item
                            </button>

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block font-semibold text-slate-600 mb-1">
                                        Invoice discount amount (Rs., max {user.max_discount_pct}%)
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        max={Math.max(0, editSubtotal - editItemDiscount)}
                                        step="0.01"
                                        value={editDiscountAmount}
                                        disabled={hasReturns}
                                        onChange={(e) => setEditDiscountAmount(e.target.value)}
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
                                    />
                                </div>
                                <div>
                                    <label className="block font-semibold text-slate-600 mb-1">Paid amount</label>
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={editPaidAmount}
                                        disabled={hasReturns}
                                        onChange={(e) => setEditPaidAmount(e.target.value)}
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
                                    />
                                </div>
                            </div>
                            <div className="bg-slate-50 rounded-lg border border-slate-200 px-3 py-2 space-y-1">
                                <div className="flex justify-between">
                                    <span>Grand total</span>
                                    <span>Rs. {editSubtotal.toFixed(2)}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span>Item discounts</span>
                                    <span>- Rs. {editItemDiscount.toFixed(2)}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span>Invoice discount</span>
                                    <span>- Rs. {editInvoiceDiscount.toFixed(2)}</span>
                                </div>
                                <div className="flex justify-between border-t border-slate-200 pt-1 font-bold">
                                    <span>Payable amount</span>
                                    <span>Rs. {editNetTotal.toFixed(2)}</span>
                                </div>
                            </div>
                            <button
                                type="button"
                                disabled={savingEdit || editItems.length === 0}
                                onClick={saveSaleEdits}
                                className="w-full py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-semibold inline-flex items-center justify-center gap-2"
                            >
                                <Save className="w-4 h-4" />
                                {savingEdit ? "Saving invoice..." : "Save invoice changes"}
                            </button>
                        </div>
                    ) : (
                        <div className="space-y-4 text-xs">
                            <div className="flex justify-between text-slate-500 text-[11px]">
                                <span>Customer: {selectedSale.customer_name}</span>
                                <span>Due: Rs. {Number(selectedSale.due_amount || 0).toFixed(2)}</span>
                            </div>

                            <div>
                                <label className="block font-semibold text-slate-600 mb-1">Return Reason</label>
                                <input
                                    type="text"
                                    value={returnReason}
                                    onChange={(e) => setReturnReason(e.target.value)}
                                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                />
                            </div>

                            <div className="divide-y divide-slate-100 border-t border-slate-100">
                                {selectedSale.items?.map((item) => {
                                    const remainingReturnable = Number(item.qty) - Number(item.returned_qty || 0);
                                    return (
                                        <div key={item.id} className="py-3 space-y-2">
                                            <div className="flex justify-between font-semibold text-slate-900">
                                                <span>
                                                    {item.medicine_name}{" "}
                                                    <span className="font-mono text-[11px] text-slate-400">
                                                        [{item.batch_no}]
                                                    </span>
                                                </span>
                                                <span>Rs. {Number(item.line_total).toFixed(2)}</span>
                                            </div>
                                            <div className="text-[11px] text-slate-500 flex justify-between">
                                                <span>Sold: {item.qty} • Returned: {item.returned_qty || 0}</span>
                                                <span>Returnable: {remainingReturnable}</span>
                                            </div>
                                            {remainingReturnable > 0 && (
                                                <div className="flex items-center gap-2 pt-1">
                                                    <input
                                                        type="number"
                                                        min="1"
                                                        max={remainingReturnable}
                                                        placeholder="Qty"
                                                        value={returnQty[item.id] || ""}
                                                        onChange={(e) =>
                                                            setReturnQty((prev) => ({ ...prev, [item.id]: e.target.value }))
                                                        }
                                                        className="w-20 px-2.5 py-1.5 border border-slate-300 rounded-lg"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => handleReturnItem(item.id)}
                                                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold inline-flex items-center gap-1"
                                                    >
                                                        <RotateCcw className="w-3.5 h-3.5" /> Return Item
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}