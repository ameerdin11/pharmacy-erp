import React, { useEffect, useState } from "react";
import { Wallet, Plus, CheckCircle2 } from "lucide-react";

const API_BASE = "http://localhost:8000";

export default function Accounts({ user }) {
    const [expenses, setExpenses] = useState([]);
    const [summary, setSummary] = useState(null);
    const [category, setCategory] = useState("Utility Bill");
    const [amount, setAmount] = useState("");
    const [paymentMethod, setPaymentMethod] = useState("CASH");
    const [notes, setNotes] = useState("");
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    const loadData = async () => {
        const [expRes, sumRes] = await Promise.all([
            fetch(`${API_BASE}/api/expenses?limit=100`),
            fetch(`${API_BASE}/api/dashboard/summary`),
        ]);
        if (expRes.ok) setExpenses(await expRes.json());
        if (sumRes.ok) setSummary(await sumRes.json());
    };

    useEffect(() => {
        loadData();
    }, []);

    const handleAddExpense = async (e) => {
        e.preventDefault();
        setError("");
        setMessage("");
        setSaving(true);

        try {
            const res = await fetch(`${API_BASE}/api/expenses`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    category,
                    amount: Number(amount),
                    payment_method: paymentMethod,
                    notes,
                    recorded_by: user.username,
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.detail || "Failed to record expense");
            } else {
                setMessage(`Expense recorded: ${data.category} — Rs. ${Number(data.amount).toFixed(2)}`);
                setAmount("");
                setNotes("");
                await loadData();
            }
        } catch {
            setError("Network error while saving expense.");
        } finally {
            setSaving(false);
        }
    };

    const totalExpenses = expenses.reduce((sum, item) => sum + Number(item.amount || 0), 0);

    return (
        <div className="p-6 space-y-6">
            <div>
                <h1 className="text-xl font-bold text-slate-900">Cash & Accounts</h1>
                <p className="text-xs text-slate-500">
                    Track operating expenses and monitor today&apos;s sales, gross profit, and net profit.
                </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white p-4 rounded-xl border border-slate-200">
                    <div className="text-xs text-slate-500 font-medium">TODAY&apos;S SALES</div>
                    <div className="mt-1.5 text-lg font-bold text-slate-900">
                        Rs. {Number(summary?.today_sales || 0).toFixed(2)}
                    </div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200">
                    <div className="text-xs text-slate-500 font-medium">TODAY&apos;S NET PROFIT</div>
                    <div className="mt-1.5 text-lg font-bold text-emerald-700">
                        Rs. {Number(summary?.today_net_profit || 0).toFixed(2)}
                    </div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200">
                    <div className="text-xs text-slate-500 font-medium">RECORDED EXPENSES</div>
                    <div className="mt-1.5 text-lg font-bold text-red-600">
                        Rs. {totalExpenses.toFixed(2)}
                    </div>
                </div>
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
                    onSubmit={handleAddExpense}
                    className="lg:col-span-4 bg-white p-5 rounded-xl border border-slate-200 space-y-3 text-xs h-fit"
                >
                    <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <Wallet className="w-4 h-4 text-teal-600" /> Record Expense
                    </h2>

                    <div>
                        <label className="block font-semibold text-slate-600 mb-1">Category *</label>
                        <select
                            value={category}
                            onChange={(e) => setCategory(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                        >
                            <option value="Utility Bill">Utility Bill</option>
                            <option value="Shop Rent">Shop Rent</option>
                            <option value="Staff Salary">Staff Salary</option>
                            <option value="Packaging & Bags">Packaging & Bags</option>
                            <option value="Maintenance">Maintenance</option>
                            <option value="Miscellaneous">Miscellaneous</option>
                        </select>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block font-semibold text-slate-600 mb-1">Amount (Rs.) *</label>
                            <input
                                type="number"
                                step="0.01"
                                min="0.01"
                                required
                                value={amount}
                                onChange={(e) => setAmount(e.target.value)}
                                placeholder="0.00"
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                            />
                        </div>
                        <div>
                            <label className="block font-semibold text-slate-600 mb-1">Method</label>
                            <select
                                value={paymentMethod}
                                onChange={(e) => setPaymentMethod(e.target.value)}
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                            >
                                <option value="CASH">CASH</option>
                                <option value="CARD">CARD</option>
                            </select>
                        </div>
                    </div>

                    <div>
                        <label className="block font-semibold text-slate-600 mb-1">Notes</label>
                        <input
                            type="text"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="Optional description"
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={saving}
                        className="w-full py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-1.5"
                    >
                        <Plus className="w-4 h-4" />
                        {saving ? "Saving..." : "Save Expense"}
                    </button>
                </form>

                <div className="lg:col-span-8">
                    <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase">
                                    <th className="py-3 px-4">Date & Time</th>
                                    <th className="py-3 px-4">Category</th>
                                    <th className="py-3 px-4">Notes</th>
                                    <th className="py-3 px-4 text-right">Amount</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs">
                                {expenses.length === 0 ? (
                                    <tr>
                                        <td colSpan={4} className="py-8 text-center text-slate-400">
                                            No expenses recorded yet.
                                        </td>
                                    </tr>
                                ) : (
                                    expenses.map((exp) => (
                                        <tr key={exp.id} className="hover:bg-slate-50">
                                            <td className="py-3 px-4 text-[11px] text-slate-400">{exp.created_at}</td>
                                            <td className="py-3 px-4 font-semibold text-slate-900">
                                                {exp.category}{" "}
                                                <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                                    {exp.payment_method}
                                                </span>
                                            </td>
                                            <td className="py-3 px-4 text-slate-600">{exp.notes || "—"}</td>
                                            <td className="py-3 px-4 text-right font-bold text-red-600">
                                                Rs. {Number(exp.amount).toFixed(2)}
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