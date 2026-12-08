import React, { useEffect, useState } from "react";
import { UserPlus, Search, Wallet } from "lucide-react";

const API_BASE = "http://localhost:8000";

export default function Customers({ user }) {
    const [customers, setCustomers] = useState([]);
    const [search, setSearch] = useState("");
    const [name, setName] = useState("");
    const [phone, setPhone] = useState("");
    const [creditLimit, setCreditLimit] = useState("5000");
    const [selectedCustomer, setSelectedCustomer] = useState(null);
    const [ledger, setLedger] = useState(null);
    const [paymentAmount, setPaymentAmount] = useState("");
    const [paymentNotes, setPaymentNotes] = useState("");
    const [savingPayment, setSavingPayment] = useState(false);
    const [error, setError] = useState("");

    const loadCustomers = async () => {
        const params = new URLSearchParams();
        if (search.trim()) params.append("search", search.trim());
        const res = await fetch(`${API_BASE}/api/customers?${params.toString()}`);
        if (res.ok) setCustomers(await res.json());
    };

    useEffect(() => {
        loadCustomers();
    }, [search]);

    const handleAddCustomer = async (e) => {
        e.preventDefault();
        setError("");
        const res = await fetch(`${API_BASE}/api/customers`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                name,
                phone,
                credit_limit: Number(creditLimit || 0),
            }),
        });
        const data = await res.json();
        if (!res.ok) {
            setError(data.detail || "Failed to add customer");
        } else {
            setName("");
            setPhone("");
            setCreditLimit("5000");
            loadCustomers();
        }
    };

    const openLedger = async (customer) => {
        setSelectedCustomer(customer);
        setLedger(null);
        setError("");
        try {
            const res = await fetch(`${API_BASE}/api/customers/${customer.id}/ledger`);
            const data = await res.json();
            if (!res.ok) {
                setError(data.detail || "Could not load customer account.");
                return;
            }
            setLedger(data);
        } catch {
            setError("Network error while loading customer account.");
        }
    };

    const handleRecordPayment = async () => {
        if (!selectedCustomer) return;
        setError("");
        const amount = Number(paymentAmount || 0);
        if (amount <= 0) {
            setError("Enter a valid payment amount.");
            return;
        }
        setSavingPayment(true);
        try {
            const res = await fetch(`${API_BASE}/api/customers/${selectedCustomer.id}/payments`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    amount,
                    method: "CASH",
                    notes: paymentNotes || "Cash khata payment",
                    recorded_by: user.username,
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.detail || "Failed to record payment");
                return;
            }
            setPaymentAmount("");
            setPaymentNotes("");
            await loadCustomers();
            await openLedger(selectedCustomer);
        } catch {
            setError("Network error while recording payment.");
        } finally {
            setSavingPayment(false);
        }
    };

    const formatRs = (value) =>
        `Rs. ${Number(value || 0).toLocaleString("en-PK", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        })}`;

    return (
        <div className="p-6 space-y-6">
            <div>
                <h1 className="text-xl font-bold text-slate-900">Customers & Credit (Udhaar)</h1>
                <p className="text-xs text-slate-500">
                    Manage customer profiles, credit limits, outstanding balances, and udhaar recoveries.
                </p>
            </div>

            {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                    {error}
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <form
                    onSubmit={handleAddCustomer}
                    className="lg:col-span-4 bg-white p-5 rounded-xl border border-slate-200 space-y-3 text-xs h-fit"
                >
                    <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <UserPlus className="w-4 h-4 text-teal-600" /> Add Customer
                    </h2>
                    <div>
                        <label className="block font-semibold text-slate-600 mb-1">Full Name *</label>
                        <input
                            type="text"
                            required
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="e.g. Tariq Mahmood"
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                        />
                    </div>
                    <div>
                        <label className="block font-semibold text-slate-600 mb-1">Phone</label>
                        <input
                            type="text"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="0300-1234567"
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                        />
                    </div>
                    <div>
                        <label className="block font-semibold text-slate-600 mb-1">Credit Limit (Rs.)</label>
                        <input
                            type="number"
                            step="100"
                            min="0"
                            value={creditLimit}
                            onChange={(e) => setCreditLimit(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                        />
                    </div>
                    <button
                        type="submit"
                        className="w-full py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold"
                    >
                        Save Customer
                    </button>
                </form>

                <div className="lg:col-span-8 space-y-4">
                    <div className="bg-white p-3 rounded-xl border border-slate-200 relative">
                        <Search className="w-4 h-4 text-slate-400 absolute left-6 top-5.5" />
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search customer by name or phone..."
                            className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-xs"
                        />
                    </div>

                    <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase">
                                    <th className="py-3 px-4">Customer</th>
                                    <th className="py-3 px-4">Credit Limit</th>
                                    <th className="py-3 px-4">Current Due</th>
                                    <th className="py-3 px-4 text-right">Account</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs">
                                {customers.length === 0 ? (
                                    <tr>
                                        <td colSpan={4} className="py-8 text-center text-slate-400">
                                            No customers registered yet.
                                        </td>
                                    </tr>
                                ) : (
                                    customers.map((c) => (
                                        <tr key={c.id} className="hover:bg-slate-50">
                                            <td className="py-3 px-4">
                                                <div className="font-semibold text-slate-900">{c.name}</div>
                                                <div className="text-[11px] text-slate-400">{c.phone || "—"}</div>
                                            </td>
                                            <td className="py-3 px-4 text-slate-700">
                                                Rs. {Number(c.credit_limit || 0).toFixed(2)}
                                            </td>
                                            <td className="py-3 px-4 font-bold text-red-600">
                                                Rs. {Number(c.current_balance || 0).toFixed(2)}
                                            </td>
                                            <td className="py-3 px-4 text-right">
                                                <button
                                                    type="button"
                                                    onClick={() => openLedger(c)}
                                                    className="px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold inline-flex items-center gap-1"
                                                >
                                                    <Wallet className="w-3.5 h-3.5" /> View Khata
                                                </button>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>

                    {selectedCustomer && (
                        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                            <div className="p-4 border-b border-slate-100 flex items-start justify-between gap-3">
                                <div>
                                    <h2 className="text-sm font-bold text-slate-900">
                                        {selectedCustomer.name}&apos;s Khata
                                    </h2>
                                    <p className="text-[11px] text-slate-500 mt-1">
                                        Outstanding:{" "}
                                        <span className="font-bold text-red-600">
                                            {formatRs(ledger?.current_balance ?? selectedCustomer.current_balance)}
                                        </span>
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSelectedCustomer(null);
                                        setLedger(null);
                                    }}
                                    className="text-xs text-slate-500 hover:text-slate-900"
                                >
                                    Close
                                </button>
                            </div>

                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[640px] text-left border-collapse">
                                    <thead>
                                        <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold text-slate-500 uppercase">
                                            <th className="py-2.5 px-3">Date &amp; Time</th>
                                            <th className="py-2.5 px-3">Details</th>
                                            <th className="py-2.5 px-3">Method</th>
                                            <th className="py-2.5 px-3 text-right">Debit</th>
                                            <th className="py-2.5 px-3 text-right">Credit</th>
                                            <th className="py-2.5 px-3 text-right">Balance</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 text-xs">
                                        {!ledger ? (
                                            <tr>
                                                <td colSpan={6} className="py-6 text-center text-slate-400">
                                                    Loading account history...
                                                </td>
                                            </tr>
                                        ) : ledger.entries.length === 0 ? (
                                            <tr>
                                                <td colSpan={6} className="py-6 text-center text-slate-400">
                                                    No invoices or payments recorded for this customer yet.
                                                </td>
                                            </tr>
                                        ) : (
                                            ledger.entries.map((entry, index) => (
                                                <tr key={`${entry.kind}-${index}`}>
                                                    <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                                                        {entry.created_at}
                                                    </td>
                                                    <td className="py-2.5 px-3 font-medium text-slate-800">
                                                        {entry.description}
                                                    </td>
                                                    <td className="py-2.5 px-3">{entry.method || "—"}</td>
                                                    <td className="py-2.5 px-3 text-right">
                                                        {entry.debit ? formatRs(entry.debit) : "—"}
                                                    </td>
                                                    <td className="py-2.5 px-3 text-right text-emerald-700">
                                                        {entry.credit ? formatRs(entry.credit) : "—"}
                                                    </td>
                                                    <td className="py-2.5 px-3 text-right font-bold">
                                                        {formatRs(entry.balance)}
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>

                            <div className="p-4 border-t border-slate-100">
                                <h3 className="text-xs font-bold text-slate-800 mb-2">Record cash payment</h3>
                                <div className="grid grid-cols-1 sm:grid-cols-[1fr_2fr_auto] gap-2">
                                    <input
                                        type="number"
                                        min="0.01"
                                        max={Number(ledger?.current_balance || 0)}
                                        step="0.01"
                                        value={paymentAmount}
                                        onChange={(e) => setPaymentAmount(e.target.value)}
                                        placeholder="Amount received"
                                        className="px-3 py-2 border border-slate-300 rounded-lg text-xs"
                                    />
                                    <input
                                        type="text"
                                        value={paymentNotes}
                                        onChange={(e) => setPaymentNotes(e.target.value)}
                                        placeholder="Note (optional)"
                                        className="px-3 py-2 border border-slate-300 rounded-lg text-xs"
                                    />
                                    <button
                                        type="button"
                                        disabled={savingPayment || Number(ledger?.current_balance || 0) <= 0}
                                        onClick={handleRecordPayment}
                                        className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold"
                                    >
                                        {savingPayment ? "Saving..." : "Record cash"}
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}