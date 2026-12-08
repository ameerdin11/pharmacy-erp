import React, { useEffect, useRef, useState } from "react";
import { Truck, Plus, CheckCircle2 } from "lucide-react";

const API_BASE = "http://localhost:8000";
const ITEM_FIELDS = ["medicine_id", "qty", "unit_cost", "selling_price", "batch_no", "expiry_date"];

const createPurchaseItem = () => ({
    key: `${Date.now()}-${Math.random()}`,
    medicine_id: "",
    qty: "1",
    unit_cost: "",
    selling_price: "",
    batch_no: "",
    expiry_date: "",
});

export default function Purchases({ user }) {
    const [suppliers, setSuppliers] = useState([]);
    const [medicines, setMedicines] = useState([]);
    const [purchases, setPurchases] = useState([]);

    const [newSupplierName, setNewSupplierName] = useState("");
    const [newSupplierPhone, setNewSupplierPhone] = useState("");

    const [supplierId, setSupplierId] = useState("");
    const [supplierName, setSupplierName] = useState("General Distributor");
    const [invoiceRef, setInvoiceRef] = useState("");
    const [paymentStatus, setPaymentStatus] = useState("PAID");

    const [purchaseItems, setPurchaseItems] = useState([createPurchaseItem()]);

    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);
    const purchaseFormRef = useRef(null);
    const supplierSelectRef = useRef(null);
    const itemRefs = useRef([]);

    const loadAll = async () => {
        const [supRes, medRes, purRes] = await Promise.all([
            fetch(`${API_BASE}/api/suppliers`),
            fetch(`${API_BASE}/api/medicines`),
            fetch(`${API_BASE}/api/purchases`),
        ]);
        if (supRes.ok) {
            const supList = await supRes.json();
            setSuppliers(supList);
        }
        if (medRes.ok) {
            setMedicines(await medRes.json());
        }
        if (purRes.ok) {
            setPurchases(await purRes.json());
        }
    };

    useEffect(() => {
        loadAll();
    }, []);

    useEffect(() => {
        supplierSelectRef.current?.focus();
    }, []);

    useEffect(() => {
        const handleShortcut = (event) => {
            if (event.key === "F12") {
                event.preventDefault();
                if (!saving) purchaseFormRef.current?.requestSubmit();
            }
        };
        window.addEventListener("keydown", handleShortcut);
        return () => window.removeEventListener("keydown", handleShortcut);
    }, [saving]);

    const focusPurchaseField = (rowIndex, field) => {
        itemRefs.current[rowIndex]?.[field]?.focus();
    };

    const advancePurchaseField = (rowIndex, field) => {
        const fieldIndex = ITEM_FIELDS.indexOf(field);
        if (fieldIndex < ITEM_FIELDS.length - 1) {
            focusPurchaseField(rowIndex, ITEM_FIELDS[fieldIndex + 1]);
            return;
        }
        const nextRowIndex = rowIndex + 1;
        if (nextRowIndex < purchaseItems.length) {
            focusPurchaseField(nextRowIndex, "medicine_id");
            return;
        }
        setPurchaseItems((previous) => [...previous, createPurchaseItem()]);
        window.setTimeout(() => focusPurchaseField(nextRowIndex, "medicine_id"), 0);
    };

    const handlePurchaseItemKeyDown = (event, rowIndex, field) => {
        if (event.key === "Enter" || event.key === "ArrowRight") {
            event.preventDefault();
            advancePurchaseField(rowIndex, field);
        }
    };

    const updatePurchaseItem = (rowIndex, updates) => {
        setPurchaseItems((previous) =>
            previous.map((item, index) => (index === rowIndex ? { ...item, ...updates } : item))
        );
    };

    const handleMedicineSelect = (rowIndex, idStr) => {
        const found = medicines.find((m) => String(m.id) === idStr);
        updatePurchaseItem(rowIndex, {
            medicine_id: idStr,
            unit_cost: found ? String(found.default_purchase_price || "") : "",
            selling_price: found ? String(found.selling_price || "") : "",
        });
    };

    const handleAddSupplier = async (e) => {
        e.preventDefault();
        setError("");
        const res = await fetch(`${API_BASE}/api/suppliers`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: newSupplierName, phone: newSupplierPhone }),
        });
        const data = await res.json();
        if (!res.ok) {
            setError(data.detail || "Failed to add supplier");
        } else {
            setNewSupplierName("");
            setNewSupplierPhone("");
            await loadAll();
            setSupplierId(String(data.id));
            setSupplierName(data.name);
        }
    };

    const handleCreatePurchase = async (e) => {
        e.preventDefault();
        setError("");
        setMessage("");
        setSaving(true);

        try {
            const res = await fetch(`${API_BASE}/api/purchases`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    supplier_id: supplierId ? Number(supplierId) : null,
                    supplier_name: supplierName,
                    invoice_ref: invoiceRef,
                    payment_status: paymentStatus,
                    created_by: user.username,
                    items: purchaseItems.map((item) => ({
                        medicine_id: Number(item.medicine_id),
                        batch_no: item.batch_no,
                        expiry_date: item.expiry_date,
                        qty: Number(item.qty),
                        unit_cost: Number(item.unit_cost),
                        selling_price: item.selling_price ? Number(item.selling_price) : null,
                    })),
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.detail || "Failed to record purchase");
            } else {
                setMessage(`Purchase ${data.po_no} recorded — Stock batch updated.`);
                setPurchaseItems([createPurchaseItem()]);
                setInvoiceRef("");
                await loadAll();
            }
        } catch {
            setError("Network error while recording purchase.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="p-6 space-y-6">
            <div>
                <h1 className="text-xl font-bold text-slate-900">Purchases & Suppliers</h1>
                <p className="text-xs text-slate-500">
                    Select a company, enter multiple stock items, and save the complete purchase with F12.
                </p>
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

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left: Purchase Entry & Quick Supplier */}
                <div className="lg:col-span-7 space-y-4">
                    <form
                        ref={purchaseFormRef}
                        onSubmit={handleCreatePurchase}
                        className="bg-white p-5 rounded-xl border border-slate-200 space-y-3 text-xs"
                    >
                        <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                            <Truck className="w-4 h-4 text-teal-600" /> Record Stock Purchase (F12 to save)
                        </h2>

                        <div>
                            <label className="block font-semibold text-slate-600 mb-1">Company Name</label>
                            <select
                                ref={supplierSelectRef}
                                value={supplierId}
                                onChange={(e) => {
                                    const val = e.target.value;
                                    setSupplierId(val);
                                    const found = suppliers.find((s) => String(s.id) === val);
                                    setSupplierName(found ? found.name : "General Distributor");
                                }}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === "ArrowRight") {
                                        e.preventDefault();
                                        focusPurchaseField(0, "medicine_id");
                                    }
                                }}
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                            >
                                <option value="">General Distributor</option>
                                {suppliers.map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {s.name}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="overflow-x-auto border-y border-slate-100">
                            <table className="w-full min-w-[850px] text-left">
                                <thead>
                                    <tr className="text-[10px] uppercase text-slate-500 border-b">
                                        <th className="py-2 pr-2">Item name</th>
                                        <th className="py-2 px-1">Quantity</th>
                                        <th className="py-2 px-1">TP</th>
                                        <th className="py-2 px-1">Retail</th>
                                        <th className="py-2 px-1">Batch No</th>
                                        <th className="py-2 px-1">Expire</th>
                                        <th className="py-2 px-1 text-right">Total</th>
                                        <th className="py-2 pl-1"></th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {purchaseItems.map((item, rowIndex) => (
                                        <tr key={item.key}>
                                            <td className="py-2 pr-2">
                                                <select
                                                    ref={(node) => {
                                                        if (!itemRefs.current[rowIndex]) itemRefs.current[rowIndex] = {};
                                                        itemRefs.current[rowIndex].medicine_id = node;
                                                    }}
                                                    required
                                                    value={item.medicine_id}
                                                    onChange={(e) => handleMedicineSelect(rowIndex, e.target.value)}
                                                    onKeyDown={(e) =>
                                                        handlePurchaseItemKeyDown(e, rowIndex, "medicine_id")
                                                    }
                                                    className="w-52 px-2 py-1.5 border border-slate-300 rounded"
                                                >
                                                    <option value="" disabled>Select medicine</option>
                                                    {medicines.map((medicine) => (
                                                        <option key={medicine.id} value={medicine.id}>
                                                            {medicine.name} {medicine.strength} ({medicine.code})
                                                        </option>
                                                    ))}
                                                </select>
                                            </td>
                                            <td className="py-2 px-1">
                                                <input
                                                    ref={(node) => {
                                                        if (!itemRefs.current[rowIndex]) itemRefs.current[rowIndex] = {};
                                                        itemRefs.current[rowIndex].qty = node;
                                                    }}
                                                    type="number"
                                                    min="1"
                                                    required
                                                    value={item.qty}
                                                    onChange={(e) => updatePurchaseItem(rowIndex, { qty: e.target.value })}
                                                    onKeyDown={(e) => handlePurchaseItemKeyDown(e, rowIndex, "qty")}
                                                    className="w-20 px-1.5 py-1.5 border border-slate-300 rounded"
                                                />
                                            </td>
                                            <td className="py-2 px-1">
                                                <input
                                                    ref={(node) => {
                                                        if (!itemRefs.current[rowIndex]) itemRefs.current[rowIndex] = {};
                                                        itemRefs.current[rowIndex].unit_cost = node;
                                                    }}
                                                    type="number"
                                                    min="0"
                                                    step="0.01"
                                                    required
                                                    value={item.unit_cost}
                                                    onChange={(e) =>
                                                        updatePurchaseItem(rowIndex, { unit_cost: e.target.value })
                                                    }
                                                    onKeyDown={(e) =>
                                                        handlePurchaseItemKeyDown(e, rowIndex, "unit_cost")
                                                    }
                                                    className="w-24 px-1.5 py-1.5 border border-slate-300 rounded"
                                                />
                                            </td>
                                            <td className="py-2 px-1">
                                                <input
                                                    ref={(node) => {
                                                        if (!itemRefs.current[rowIndex]) itemRefs.current[rowIndex] = {};
                                                        itemRefs.current[rowIndex].selling_price = node;
                                                    }}
                                                    type="number"
                                                    min="0"
                                                    step="0.01"
                                                    value={item.selling_price}
                                                    onChange={(e) =>
                                                        updatePurchaseItem(rowIndex, { selling_price: e.target.value })
                                                    }
                                                    onKeyDown={(e) =>
                                                        handlePurchaseItemKeyDown(e, rowIndex, "selling_price")
                                                    }
                                                    className="w-24 px-1.5 py-1.5 border border-slate-300 rounded"
                                                />
                                            </td>
                                            <td className="py-2 px-1">
                                                <input
                                                    ref={(node) => {
                                                        if (!itemRefs.current[rowIndex]) itemRefs.current[rowIndex] = {};
                                                        itemRefs.current[rowIndex].batch_no = node;
                                                    }}
                                                    type="text"
                                                    required
                                                    value={item.batch_no}
                                                    onChange={(e) => updatePurchaseItem(rowIndex, { batch_no: e.target.value })}
                                                    onKeyDown={(e) =>
                                                        handlePurchaseItemKeyDown(e, rowIndex, "batch_no")
                                                    }
                                                    className="w-24 px-1.5 py-1.5 border border-slate-300 rounded"
                                                />
                                            </td>
                                            <td className="py-2 px-1">
                                                <input
                                                    ref={(node) => {
                                                        if (!itemRefs.current[rowIndex]) itemRefs.current[rowIndex] = {};
                                                        itemRefs.current[rowIndex].expiry_date = node;
                                                    }}
                                                    type="date"
                                                    required
                                                    value={item.expiry_date}
                                                    onChange={(e) =>
                                                        updatePurchaseItem(rowIndex, { expiry_date: e.target.value })
                                                    }
                                                    onKeyDown={(e) =>
                                                        handlePurchaseItemKeyDown(e, rowIndex, "expiry_date")
                                                    }
                                                    className="w-36 px-1.5 py-1.5 border border-slate-300 rounded"
                                                />
                                            </td>
                                            <td className="py-2 px-1 text-right font-semibold">
                                                Rs. {(Number(item.qty || 0) * Number(item.unit_cost || 0)).toFixed(2)}
                                            </td>
                                            <td className="py-2 pl-1 text-right">
                                                {purchaseItems.length > 1 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setPurchaseItems((previous) =>
                                                                previous.filter((_, index) => index !== rowIndex)
                                                            );
                                                        }}
                                                        aria-label="Remove purchase item"
                                                        className="text-slate-400 hover:text-red-600 px-1"
                                                    >
                                                        ×
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        <div className="flex items-center justify-between">
                            <button
                                type="button"
                                onClick={() => setPurchaseItems((previous) => [...previous, createPurchaseItem()])}
                                className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1"
                            >
                                <Plus className="w-3.5 h-3.5" /> Add item
                            </button>
                            <span className="font-bold text-slate-700">
                                Purchase total: Rs. {purchaseItems.reduce(
                                    (sum, item) => sum + Number(item.qty || 0) * Number(item.unit_cost || 0),
                                    0
                                ).toFixed(2)}
                            </span>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="block font-semibold text-slate-600 mb-1">Company Bill Ref</label>
                                <input
                                    type="text"
                                    value={invoiceRef}
                                    onChange={(e) => setInvoiceRef(e.target.value)}
                                    placeholder="Optional ref"
                                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                />
                            </div>
                            <div>
                                <label className="block font-semibold text-slate-600 mb-1">Payment Status</label>
                                <select
                                    value={paymentStatus}
                                    onChange={(e) => setPaymentStatus(e.target.value)}
                                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                                >
                                    <option value="PAID">PAID</option>
                                    <option value="CREDIT">CREDIT (Payable)</option>
                                </select>
                            </div>
                        </div>

                        <button
                            type="submit"
                            disabled={saving || medicines.length === 0 || purchaseItems.length === 0}
                            className="w-full py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-1.5"
                        >
                            <Plus className="w-4 h-4" />
                            {saving ? "Saving Purchase..." : "Save Purchase (F12)"}
                        </button>
                    </form>

                    <form
                        onSubmit={handleAddSupplier}
                        className="bg-white p-4 rounded-xl border border-slate-200 space-y-2.5 text-xs"
                    >
                        <h3 className="font-bold text-slate-800">Quick Add Company</h3>
                        <div className="grid grid-cols-2 gap-2">
                            <input
                                type="text"
                                required
                                value={newSupplierName}
                                onChange={(e) => setNewSupplierName(e.target.value)}
                                placeholder="Company name"
                                className="px-3 py-2 border border-slate-300 rounded-lg"
                            />
                            <input
                                type="text"
                                value={newSupplierPhone}
                                onChange={(e) => setNewSupplierPhone(e.target.value)}
                                placeholder="Phone"
                                className="px-3 py-2 border border-slate-300 rounded-lg"
                            />
                        </div>
                        <button
                            type="submit"
                            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                        >
                            Add Company
                        </button>
                    </form>
                </div>

                {/* Right: Recent Purchases */}
                <div className="lg:col-span-5">
                    <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase">
                                    <th className="py-3 px-4">PO No</th>
                                    <th className="py-3 px-4">Company</th>
                                    <th className="py-3 px-4">Status</th>
                                    <th className="py-3 px-4">Total</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs">
                                {purchases.length === 0 ? (
                                    <tr>
                                        <td colSpan={4} className="py-8 text-center text-slate-400">
                                            No purchase orders recorded yet.
                                        </td>
                                    </tr>
                                ) : (
                                    purchases.map((p) => (
                                        <tr key={p.id} className="hover:bg-slate-50">
                                            <td className="py-3 px-4">
                                                <div className="font-mono font-semibold text-slate-900">{p.po_no}</div>
                                                <div className="text-[11px] text-slate-400">{p.created_at}</div>
                                            </td>
                                            <td className="py-3 px-4 text-slate-700">{p.supplier_name}</td>
                                            <td className="py-3 px-4">
                                                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-semibold">
                                                    {p.payment_status}
                                                </span>
                                            </td>
                                            <td className="py-3 px-4 font-bold text-slate-900">
                                                Rs. {Number(p.total_amount).toFixed(2)}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    );
}