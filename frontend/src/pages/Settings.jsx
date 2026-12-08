import React, { useEffect, useState } from "react";
import { Settings as SettingsIcon, Database, CheckCircle2, Save } from "lucide-react";

const API_BASE = "http://localhost:8000";

export default function Settings({ user }) {
    const [pharmacyName, setPharmacyName] = useState("RAZT MEDICOS & VTTNARY");
    const [phone, setPhone] = useState("");
    const [address, setAddress] = useState("");
    const [receiptFooter, setReceiptFooter] = useState("");
    const [nearExpiryDays, setNearExpiryDays] = useState("90");
    const [dbPath, setDbPath] = useState("");
    const [users, setUsers] = useState([]);
    const [discountEdits, setDiscountEdits] = useState({});
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    const loadSettings = async () => {
        const res = await fetch(`${API_BASE}/api/settings`);
        if (res.ok) {
            const data = await res.json();
            setPharmacyName(data.pharmacy_name || "RAZT MEDICOS & VTTNARY");
            setPhone(data.phone || "");
            setAddress(data.address || "");
            setReceiptFooter(data.receipt_footer || "");
            setNearExpiryDays(String(data.near_expiry_days || 90));
            setDbPath(data.db_path || "");
            setUsers(data.users || []);
            const map = {};
            (data.users || []).forEach((u) => {
                map[u.username] = String(u.max_discount_pct);
            });
            setDiscountEdits(map);
        }
    };

    useEffect(() => {
        loadSettings();
    }, []);

    const handleSaveSettings = async (e) => {
        e.preventDefault();
        setError("");
        setMessage("");
        setSaving(true);
        try {
            const res = await fetch(`${API_BASE}/api/settings`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    pharmacy_name: pharmacyName,
                    phone,
                    address,
                    receipt_footer: receiptFooter,
                    near_expiry_days: Number(nearExpiryDays || 90),
                    updated_by: user.username,
                }),
            });
            const data = await res.json();
            if (!res.ok) setError(data.detail || "Failed to update settings");
            else {
                setMessage("Pharmacy settings saved successfully.");
                await loadSettings();
            }
        } catch {
            setError("Network error while saving settings.");
        } finally {
            setSaving(false);
        }
    };

    const handleUpdateDiscount = async (username) => {
        setError("");
        setMessage("");
        const val = Number(discountEdits[username]);
        const res = await fetch(`${API_BASE}/api/users/${username}/discount`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ max_discount_pct: val, updated_by: user.username }),
        });
        const data = await res.json();
        if (!res.ok) setError(data.detail || "Failed to update discount limit");
        else {
            setMessage(`Updated ${username} max discount to ${val}%.`);
            await loadSettings();
        }
    };

    const handleBackup = async () => {
        setError("");
        setMessage("");
        const res = await fetch(`${API_BASE}/api/backup?created_by=${user.username}`, {
            method: "POST",
        });
        const data = await res.json();
        if (!res.ok) setError(data.detail || "Backup failed");
        else setMessage(`Backup created at: ${data.backup_path}`);
    };

    return (
        <div className="p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-xl font-bold text-slate-900">Settings & Backup</h1>
                    <p className="text-xs text-slate-500">
                        Configure pharmacy profile, staff discount limits, and local SQLite backups.
                    </p>
                </div>

                <button
                    type="button"
                    onClick={handleBackup}
                    className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                    <Database className="w-4 h-4 text-teal-400" /> Backup Database Now
                </button>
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
                <form
                    onSubmit={handleSaveSettings}
                    className="lg:col-span-6 bg-white p-5 rounded-xl border border-slate-200 space-y-3 text-xs"
                >
                    <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <SettingsIcon className="w-4 h-4 text-teal-600" /> Pharmacy Profile
                    </h2>

                    <div>
                        <label className="block font-semibold text-slate-600 mb-1">Pharmacy Name *</label>
                        <input
                            type="text"
                            required
                            value={pharmacyName}
                            onChange={(e) => setPharmacyName(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block font-semibold text-slate-600 mb-1">Phone</label>
                            <input
                                type="text"
                                value={phone}
                                onChange={(e) => setPhone(e.target.value)}
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                            />
                        </div>
                        <div>
                            <label className="block font-semibold text-slate-600 mb-1">Near Expiry Alert (Days)</label>
                            <input
                                type="number"
                                min="1"
                                value={nearExpiryDays}
                                onChange={(e) => setNearExpiryDays(e.target.value)}
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block font-semibold text-slate-600 mb-1">Address</label>
                        <input
                            type="text"
                            value={address}
                            onChange={(e) => setAddress(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                        />
                    </div>

                    <div>
                        <label className="block font-semibold text-slate-600 mb-1">Receipt Footer</label>
                        <input
                            type="text"
                            value={receiptFooter}
                            onChange={(e) => setReceiptFooter(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                        />
                    </div>

                    {dbPath && (
                        <div className="pt-2 text-[11px] text-slate-400 break-all">
                            SQLite DB: <span className="font-mono">{dbPath}</span>
                        </div>
                    )}

                    <button
                        type="submit"
                        disabled={saving}
                        className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold inline-flex items-center gap-1.5"
                    >
                        <Save className="w-4 h-4" />
                        {saving ? "Saving..." : "Save Settings"}
                    </button>
                </form>

                <div className="lg:col-span-6 bg-white p-5 rounded-xl border border-slate-200 space-y-3 text-xs h-fit">
                    <h2 className="text-sm font-bold text-slate-900">Staff Discount Limits (%)</h2>
                    <div className="divide-y divide-slate-100">
                        {users.map((u) => (
                            <div key={u.username} className="py-3 flex items-center justify-between gap-3">
                                <div>
                                    <div className="font-semibold text-slate-900">{u.full_name}</div>
                                    <div className="text-[11px] text-slate-400">
                                        {u.username} • {u.role}
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                    <input
                                        type="number"
                                        min="0"
                                        max="100"
                                        step="0.5"
                                        value={discountEdits[u.username] ?? ""}
                                        onChange={(e) =>
                                            setDiscountEdits((prev) => ({ ...prev, [u.username]: e.target.value }))
                                        }
                                        className="w-20 px-2.5 py-1.5 border border-slate-300 rounded-lg"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => handleUpdateDiscount(u.username)}
                                        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                                    >
                                        Update
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}