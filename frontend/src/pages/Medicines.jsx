import React, { useEffect, useState } from "react";
import { Plus, Search, Pill, Layers, AlertTriangle } from "lucide-react";

const API_BASE = "http://localhost:8000";

const INITIAL_FORM = {
    code: "",
    name: "",
    generic_name: "",
    strength: "500mg",
    category_id: "",
    dosage_form: "Tablet",
    pack_size: "10x10",
    unit: "Tablet",
    default_purchase_price: "0",
    selling_price: "",
    mrp: "",
    min_selling_price: "",
    min_stock_level: "10",
    reorder_qty: "50",
    storage_location: "Rack A-1",
    rx_required: false,
    opening_stock: "0",
    opening_batch_no: "",
    opening_expiry_date: "",
};

export default function Medicines({ user }) {
    const [viewMode, setViewMode] = useState("catalogue"); // catalogue | batches
    const [medicines, setMedicines] = useState([]);
    const [batches, setBatches] = useState([]);
    const [categories, setCategories] = useState([]);
    const [search, setSearch] = useState("");
    const [selectedCategory, setSelectedCategory] = useState("");
    const [showModal, setShowModal] = useState(false);
    const [form, setForm] = useState(INITIAL_FORM);
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    const canSeeCost = user.role === "ADMIN";

    const loadCategories = async () => {
        const res = await fetch(`${API_BASE}/api/categories`);
        if (res.ok) setCategories(await res.json());
    };

    const loadMedicines = async () => {
        const params = new URLSearchParams();
        if (search.trim()) params.append("search", search.trim());
        if (selectedCategory) params.append("category_id", selectedCategory);
        const res = await fetch(`${API_BASE}/api/medicines?${params.toString()}`);
        if (res.ok) setMedicines(await res.json());
    };

    const loadBatches = async () => {
        const params = new URLSearchParams();
        if (search.trim()) params.append("search", search.trim());
        const res = await fetch(`${API_BASE}/api/batches?${params.toString()}`);
        if (res.ok) setBatches(await res.json());
    };

    useEffect(() => {
        loadCategories();
    }, []);

    useEffect(() => {
        if (viewMode === "catalogue") {
            loadMedicines();
        } else {
            loadBatches();
        }
    }, [viewMode, search, selectedCategory]);

    const handleCreateMedicine = async (e) => {
        e.preventDefault();
        setError("");
        setSaving(true);

        try {
            const payload = {
                ...form,
                category_id: form.category_id ? Number(form.category_id) : null,
                default_purchase_price: Number(form.default_purchase_price || 0),
                selling_price: Number(form.selling_price),
                mrp: Number(form.mrp),
                min_selling_price: Number(form.min_selling_price || form.selling_price),
                min_stock_level: Number(form.min_stock_level || 10),
                reorder_qty: Number(form.reorder_qty || 50),
                opening_stock: Number(form.opening_stock || 0),
                opening_batch_no: form.opening_batch_no || null,
                opening_expiry_date: form.opening_expiry_date || null,
            };

            const res = await fetch(`${API_BASE}/api/medicines`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.detail || "Failed to save medicine");
            } else {
                setShowModal(false);
                setForm(INITIAL_FORM);
                loadMedicines();
                loadBatches();
            }
        } catch {
            setError("Network error communicating with backend");
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-xl font-bold text-slate-900">Medicines & Batches</h1>
                    <p className="text-xs text-slate-500">
                        Register medicines, track batch expiry (FEFO), and block expired stock from sale.
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    <button
                        onClick={() => setViewMode("catalogue")}
                        className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border ${viewMode === "catalogue"
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-white text-slate-700 border-slate-300"
                            }`}
                    >
                        <Pill className="w-3.5 h-3.5" />
                        Catalogue ({medicines.length})
                    </button>
                    <button
                        onClick={() => setViewMode("batches")}
                        className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border ${viewMode === "batches"
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-white text-slate-700 border-slate-300"
                            }`}
                    >
                        <Layers className="w-3.5 h-3.5" />
                        Batch-wise Stock (FEFO)
                    </button>
                    <button
                        onClick={() => setShowModal(true)}
                        className="px-4 py-2 rounded-lg text-xs font-semibold bg-teal-600 hover:bg-teal-700 text-white flex items-center gap-1.5"
                    >
                        <Plus className="w-4 h-4" />
                        Add Medicine
                    </button>
                </div>
            </div>

            {/* Search & Filter Bar */}
            <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap gap-3 items-center">
                <div className="relative flex-1 min-w-[220px]">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search by medicine name, generic name, code, or batch..."
                        className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                </div>

                {viewMode === "catalogue" && (
                    <select
                        value={selectedCategory}
                        onChange={(e) => setSelectedCategory(e.target.value)}
                        className="px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                    >
                        <option value="">All Categories</option>
                        {categories.map((c) => (
                            <option key={c.id} value={c.id}>
                                {c.name}
                            </option>
                        ))}
                    </select>
                )}
            </div>

            {/* Catalogue Table or Batch-wise Table */}
            {viewMode === "catalogue" ? (
                <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase">
                                <th className="py-3 px-4">Code</th>
                                <th className="py-3 px-4">Medicine</th>
                                <th className="py-3 px-4">Category</th>
                                {canSeeCost && <th className="py-3 px-4">Cost</th>}
                                <th className="py-3 px-4">Price</th>
                                <th className="py-3 px-4">Sellable</th>
                                <th className="py-3 px-4">Next Expiry</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                            {medicines.length === 0 ? (
                                <tr>
                                    <td colSpan={canSeeCost ? 7 : 6} className="py-8 text-center text-slate-400">
                                        No medicines found. Click &quot;Add Medicine&quot; to register one.
                                    </td>
                                </tr>
                            ) : (
                                medicines.map((m) => {
                                    const isLow = m.sellable_stock <= m.min_stock_level;
                                    return (
                                        <tr key={m.id} className="hover:bg-slate-50/70">
                                            <td className="py-3 px-4 font-mono text-[11px] text-slate-600">{m.code}</td>
                                            <td className="py-3 px-4">
                                                <div className="font-semibold text-slate-900">
                                                    {m.name}{" "}
                                                    <span className="font-normal text-slate-500">{m.strength}</span>
                                                    {m.rx_required ? (
                                                        <span className="ml-2 px-1.5 py-0.5 text-[10px] font-bold rounded bg-red-100 text-red-700">
                                                            Rx
                                                        </span>
                                                    ) : null}
                                                </div>
                                                <div className="text-[11px] text-slate-400">{m.generic_name || "—"}</div>
                                            </td>
                                            <td className="py-3 px-4 text-slate-600">{m.category_name || "—"}</td>
                                            {canSeeCost && (
                                                <td className="py-3 px-4 text-slate-600">
                                                    Rs. {Number(m.default_purchase_price).toFixed(2)}
                                                </td>
                                            )}
                                            <td className="py-3 px-4 font-semibold text-slate-900">
                                                Rs. {Number(m.selling_price).toFixed(2)}
                                            </td>
                                            <td className="py-3 px-4">
                                                <span
                                                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${isLow
                                                        ? "bg-amber-100 text-amber-800"
                                                        : "bg-emerald-100 text-emerald-800"
                                                        }`}
                                                >
                                                    {m.sellable_stock} {m.unit}
                                                </span>
                                            </td>
                                            <td className="py-3 px-4 text-slate-600">{m.next_expiry || "—"}</td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            ) : (
                <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase">
                                <th className="py-3 px-4">Medicine</th>
                                <th className="py-3 px-4">Batch No</th>
                                <th className="py-3 px-4">Expiry Date</th>
                                <th className="py-3 px-4">Days Left</th>
                                <th className="py-3 px-4">Available</th>
                                {canSeeCost && <th className="py-3 px-4">Unit Cost</th>}
                                <th className="py-3 px-4">Sale Price</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                            {batches.length === 0 ? (
                                <tr>
                                    <td colSpan={canSeeCost ? 7 : 6} className="py-8 text-center text-slate-400">
                                        No stock batches found.
                                    </td>
                                </tr>
                            ) : (
                                batches.map((b) => (
                                    <tr
                                        key={b.id}
                                        className={b.is_expired ? "bg-red-50/70" : "hover:bg-slate-50/70"}
                                    >
                                        <td className="py-3 px-4 font-semibold text-slate-900">
                                            {b.medicine_name} <span className="font-normal text-slate-500">{b.strength}</span>
                                        </td>
                                        <td className="py-3 px-4 font-mono text-[11px]">{b.batch_no}</td>
                                        <td className="py-3 px-4">{b.expiry_date}</td>
                                        <td className="py-3 px-4">
                                            {b.is_expired ? (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-100 text-red-700 text-[11px] font-bold">
                                                    <AlertTriangle className="w-3 h-3" /> EXPIRED (Blocked)
                                                </span>
                                            ) : (
                                                <span className="text-slate-700 font-medium">{b.days_left}d</span>
                                            )}
                                        </td>
                                        <td className="py-3 px-4 font-semibold">{b.available_qty}</td>
                                        {canSeeCost && (
                                            <td className="py-3 px-4 text-slate-600">
                                                Rs. {Number(b.unit_cost).toFixed(2)}
                                            </td>
                                        )}
                                        <td className="py-3 px-4 font-semibold">
                                            Rs. {Number(b.selling_price).toFixed(2)}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            )}

            {/* Add Medicine Modal */}
            {showModal && (
                <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
                    <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6">
                        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                            <h2 className="text-base font-bold text-slate-900">Register New Medicine</h2>
                            <button
                                onClick={() => setShowModal(false)}
                                className="text-xs text-slate-400 hover:text-slate-700"
                            >
                                Close
                            </button>
                        </div>

                        {error && (
                            <div className="mt-3 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                                {error}
                            </div>
                        )}

                        <form onSubmit={handleCreateMedicine} className="mt-4 space-y-4 text-xs">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block font-semibold text-slate-600 mb-1">Medicine Name *</label>
                                    <input
                                        type="text"
                                        required
                                        value={form.name}
                                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                                        placeholder="e.g. Paracip"
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                    />
                                </div>
                                <div>
                                    <label className="block font-semibold text-slate-600 mb-1">Generic Name</label>
                                    <input
                                        type="text"
                                        value={form.generic_name}
                                        onChange={(e) => setForm({ ...form, generic_name: e.target.value })}
                                        placeholder="e.g. Paracetamol"
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                    />
                                </div>
                                <div>
                                    <label className="block font-semibold text-slate-600 mb-1">Strength</label>
                                    <input
                                        type="text"
                                        value={form.strength}
                                        onChange={(e) => setForm({ ...form, strength: e.target.value })}
                                        placeholder="500mg"
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                    />
                                </div>
                                <div>
                                    <label className="block font-semibold text-slate-600 mb-1">Category</label>
                                    <select
                                        value={form.category_id}
                                        onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                                    >
                                        <option value="">Select category</option>
                                        {categories.map((c) => (
                                            <option key={c.id} value={c.id}>
                                                {c.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
                                <div>
                                    <label className="block font-semibold text-slate-600 mb-1">Purchase Cost</label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        value={form.default_purchase_price}
                                        onChange={(e) => setForm({ ...form, default_purchase_price: e.target.value })}
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                    />
                                </div>
                                <div>
                                    <label className="block font-semibold text-slate-600 mb-1">Selling Price *</label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        required
                                        value={form.selling_price}
                                        onChange={(e) => setForm({ ...form, selling_price: e.target.value })}
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                    />
                                </div>
                                <div>
                                    <label className="block font-semibold text-slate-600 mb-1">MRP *</label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        required
                                        value={form.mrp}
                                        onChange={(e) => setForm({ ...form, mrp: e.target.value })}
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                    />
                                </div>
                                <div>
                                    <label className="block font-semibold text-slate-600 mb-1">Min Sale Price</label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        value={form.min_selling_price}
                                        onChange={(e) => setForm({ ...form, min_selling_price: e.target.value })}
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                                <div>
                                    <label className="block font-semibold text-slate-600 mb-1">Opening Stock</label>
                                    <input
                                        type="number"
                                        min="0"
                                        value={form.opening_stock}
                                        onChange={(e) => setForm({ ...form, opening_stock: e.target.value })}
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                    />
                                </div>
                                <div>
                                    <label className="block font-semibold text-slate-600 mb-1">Opening Batch No</label>
                                    <input
                                        type="text"
                                        value={form.opening_batch_no}
                                        onChange={(e) => setForm({ ...form, opening_batch_no: e.target.value })}
                                        placeholder="e.g. PC2401"
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                    />
                                </div>
                                <div>
                                    <label className="block font-semibold text-slate-600 mb-1">
                                        Expiry Date (YYYY-MM-DD)
                                    </label>
                                    <input
                                        type="date"
                                        value={form.opening_expiry_date}
                                        onChange={(e) => setForm({ ...form, opening_expiry_date: e.target.value })}
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                    />
                                </div>
                            </div>

                            <div className="flex items-center justify-between pt-2">
                                <label className="inline-flex items-center gap-2 text-slate-700 font-medium">
                                    <input
                                        type="checkbox"
                                        checked={form.rx_required}
                                        onChange={(e) => setForm({ ...form, rx_required: e.target.checked })}
                                    />
                                    Prescription required (Rx)
                                </label>

                                <div className="flex gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowModal(false)}
                                        className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={saving}
                                        className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold"
                                    >
                                        {saving ? "Saving..." : "Save Medicine"}
                                    </button>
                                </div>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}