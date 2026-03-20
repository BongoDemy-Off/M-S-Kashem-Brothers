import { useState, useEffect } from 'react';
import { collection, query, getDocs, where } from 'firebase/firestore';
import { db } from '../firebase';
import { startOfDay, endOfDay, startOfMonth, endOfMonth, format } from 'date-fns';
import { FileText, Download, Calendar } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export default function Reports() {
  const [reportType, setReportType] = useState('daily_sales');
  const [dateRange, setDateRange] = useState('today');
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchReport = async () => {
    setLoading(true);
    setData([]);
    try {
      const today = new Date();
      let start = startOfDay(today).toISOString();
      let end = endOfDay(today).toISOString();

      if (dateRange === 'month') {
        start = startOfMonth(today).toISOString();
        end = endOfMonth(today).toISOString();
      }

      if (reportType === 'daily_sales' || reportType === 'monthly_sales') {
        const q = query(collection(db, 'sales'), where('date', '>=', start), where('date', '<=', end));
        const snap = await getDocs(q);
        setData(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime()));
      } else if (reportType === 'payment_methods') {
        const q = query(collection(db, 'sales'), where('date', '>=', start), where('date', '<=', end));
        const snap = await getDocs(q);
        const sales = snap.docs.map(d => d.data());
        
        const aggregated = sales.reduce((acc: any, sale: any) => {
          const method = sale.paymentMethod || 'Unknown';
          if (!acc[method]) {
            acc[method] = { method, count: 0, total: 0, paid: 0, due: 0 };
          }
          acc[method].count += 1;
          acc[method].total += (sale.total || 0);
          acc[method].paid += (sale.paid || 0);
          acc[method].due += (sale.due || 0);
          return acc;
        }, {});
        
        setData(Object.values(aggregated));
      } else if (reportType === 'payments') {
        const q = query(collection(db, 'payments'), where('date', '>=', start), where('date', '<=', end));
        const snap = await getDocs(q);
        setData(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime()));
      } else if (reportType === 'stock') {
        const q = query(collection(db, 'products'));
        const snap = await getDocs(q);
        setData(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      } else if (reportType === 'due') {
        const cSnap = await getDocs(query(collection(db, 'customers')));
        const sSnap = await getDocs(query(collection(db, 'suppliers')));
        
        const custDues = cSnap.docs.map(d => ({ id: d.id, type: 'Customer Receivable', name: d.data().name, amount: d.data().totalDue || 0 })).filter(d => d.amount > 0);
        const suppDues = sSnap.docs.map(d => ({ id: d.id, type: 'Supplier Payable', name: d.data().name, amount: d.data().totalDue || 0 })).filter(d => d.amount > 0);
        
        setData([...custDues, ...suppDues]);
      } else if (reportType === 'transfers') {
        const q = query(collection(db, 'stockTransfers'), where('date', '>=', start), where('date', '<=', end));
        const snap = await getDocs(q);
        setData(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime()));
      }
    } catch (error) {
      console.error("Error fetching report:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport();
  }, [reportType, dateRange]);

  const handlePrint = () => {
    window.print();
  };

  const handleExportPDF = () => {
    const doc = new jsPDF();
    
    // Add title
    doc.setFontSize(18);
    doc.text('M/S Kashem Brothers', 14, 22);
    doc.setFontSize(12);
    doc.text(`${reportType.replace('_', ' ').toUpperCase()} REPORT`, 14, 30);
    doc.setFontSize(10);
    doc.text(`Generated on: ${format(new Date(), 'PPpp')}`, 14, 36);

    let head: string[][] = [];
    let body: any[][] = [];

    if (reportType === 'daily_sales' || reportType === 'monthly_sales') {
      head = [['Date', 'Customer', 'Type', 'Method', 'Total', 'Paid', 'Due']];
      body = data.map(sale => [
        new Date(sale.date).toLocaleString(),
        sale.customerName,
        sale.type,
        sale.paymentMethod || 'N/A',
        `Tk ${sale.total}`,
        `Tk ${sale.paid}`,
        `Tk ${sale.due}`
      ]);
      body.push([
        'TOTAL', '', '', '', 
        `Tk ${data.reduce((sum, s) => sum + s.total, 0)}`,
        `Tk ${data.reduce((sum, s) => sum + s.paid, 0)}`,
        `Tk ${data.reduce((sum, s) => sum + s.due, 0)}`
      ]);
    } else if (reportType === 'payment_methods') {
      head = [['Payment Method', 'Transactions', 'Total Sales', 'Total Paid', 'Total Due']];
      body = data.map(d => [
        d.method.toUpperCase(),
        d.count,
        `Tk ${d.total}`,
        `Tk ${d.paid}`,
        `Tk ${d.due}`
      ]);
      body.push([
        'TOTAL',
        data.reduce((sum, d) => sum + d.count, 0),
        `Tk ${data.reduce((sum, d) => sum + d.total, 0)}`,
        `Tk ${data.reduce((sum, d) => sum + d.paid, 0)}`,
        `Tk ${data.reduce((sum, d) => sum + d.due, 0)}`
      ]);
    } else if (reportType === 'payments') {
      head = [['Date', 'Type', 'Entity Name', 'Amount', 'Method']];
      body = data.map(p => [
        new Date(p.date).toLocaleString(),
        p.type === 'customer_received' ? 'Customer Received' : 'Supplier Paid',
        p.entityName,
        `Tk ${p.amount}`,
        p.method.toUpperCase()
      ]);
      body.push([
        'TOTAL', '', '', 
        `Tk ${data.reduce((sum, p) => sum + p.amount, 0)}`, ''
      ]);
    } else if (reportType === 'stock') {
      head = [['Product', 'Category', 'Shop', 'Godown 1', 'Godown 2', 'Total Stock']];
      body = data.map(p => [
        p.name,
        p.category,
        p.stockShop || 0,
        p.stockGodown1 || 0,
        p.stockGodown2 || 0,
        (p.stockShop || 0) + (p.stockGodown1 || 0) + (p.stockGodown2 || 0)
      ]);
      body.push([
        'TOTAL', '',
        data.reduce((sum, p) => sum + (p.stockShop || 0), 0),
        data.reduce((sum, p) => sum + (p.stockGodown1 || 0), 0),
        data.reduce((sum, p) => sum + (p.stockGodown2 || 0), 0),
        data.reduce((sum, p) => sum + (p.stockShop || 0) + (p.stockGodown1 || 0) + (p.stockGodown2 || 0), 0)
      ]);
    } else if (reportType === 'due') {
      head = [['Type', 'Name', 'Amount Due']];
      body = data.map(d => [
        d.type,
        d.name,
        `Tk ${d.amount}`
      ]);
      body.push([
        'Total Receivable', '', 
        `Tk ${data.filter(d => d.type.includes('Receivable')).reduce((sum, d) => sum + d.amount, 0)}`
      ]);
      body.push([
        'Total Payable', '', 
        `Tk ${data.filter(d => d.type.includes('Payable')).reduce((sum, d) => sum + d.amount, 0)}`
      ]);
    } else if (reportType === 'transfers') {
      head = [['Date', 'Product', 'From', 'To', 'Qty']];
      body = data.map(t => [
        new Date(t.date).toLocaleString(),
        t.productName,
        t.fromLocation,
        t.toLocation,
        t.quantity
      ]);
    }

    autoTable(doc, {
      startY: 40,
      head: head,
      body: body,
      theme: 'grid',
      headStyles: { fillColor: [79, 70, 229] } // Indigo 600
    });

    doc.save(`${reportType}_report.pdf`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 print:hidden">
        <h1 className="text-2xl font-bold text-gray-900">Reports</h1>
        <div className="flex gap-2">
          <button 
            onClick={handleExportPDF}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-50 text-indigo-700 rounded-lg hover:bg-indigo-100 transition"
          >
            <Download size={20} />
            Export PDF
          </button>
          <button 
            onClick={handlePrint}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition"
          >
            <FileText size={20} />
            Print
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 print:hidden">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="space-y-1">
            <label className="text-sm font-medium text-gray-700">Report Type</label>
            <select 
              className="w-full p-2.5 bg-gray-50 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
              value={reportType}
              onChange={e => setReportType(e.target.value)}
            >
              <option value="daily_sales">Sales Report</option>
              <option value="payment_methods">Sales by Payment Method</option>
              <option value="payments">All Recorded Payments</option>
              <option value="stock">Stock Report</option>
              <option value="due">Due Report (Receivable/Payable)</option>
              <option value="transfers">Godown Transfers</option>
            </select>
          </div>
          
          {(reportType === 'daily_sales' || reportType === 'transfers' || reportType === 'payment_methods' || reportType === 'payments') && (
            <div className="space-y-1">
              <label className="text-sm font-medium text-gray-700">Date Range</label>
              <select 
                className="w-full p-2.5 bg-gray-50 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                value={dateRange}
                onChange={e => setDateRange(e.target.value)}
              >
                <option value="today">Today</option>
                <option value="month">This Month</option>
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Report Content */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden print:shadow-none print:border-none">
        <div className="p-6 border-b border-gray-100 text-center hidden print:block">
          <h2 className="text-2xl font-bold">M/S Kashem Brothers</h2>
          <p className="text-gray-500 capitalize">{reportType.replace('_', ' ')}</p>
          <p className="text-sm text-gray-400">{format(new Date(), 'PPpp')}</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            {reportType === 'daily_sales' && (
              <>
                <thead>
                  <tr className="bg-slate-50 text-gray-500 text-sm uppercase tracking-wider">
                    <th className="p-4 font-medium">Date</th>
                    <th className="p-4 font-medium">Customer</th>
                    <th className="p-4 font-medium">Type</th>
                    <th className="p-4 font-medium">Method</th>
                    <th className="p-4 font-medium text-right">Total</th>
                    <th className="p-4 font-medium text-right">Paid</th>
                    <th className="p-4 font-medium text-right">Due</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loading ? <tr><td colSpan={7} className="p-8 text-center">Loading...</td></tr> : 
                   data.length === 0 ? <tr><td colSpan={7} className="p-8 text-center">No sales found.</td></tr> :
                   data.map(sale => (
                    <tr key={sale.id}>
                      <td className="p-4 text-sm">{new Date(sale.date).toLocaleString()}</td>
                      <td className="p-4">{sale.customerName}</td>
                      <td className="p-4 capitalize">{sale.type}</td>
                      <td className="p-4 capitalize">{sale.paymentMethod || 'N/A'}</td>
                      <td className="p-4 text-right font-medium">৳{sale.total}</td>
                      <td className="p-4 text-right text-green-600">৳{sale.paid}</td>
                      <td className="p-4 text-right text-red-600">৳{sale.due}</td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 font-bold">
                    <td colSpan={4} className="p-4 text-right">Total:</td>
                    <td className="p-4 text-right">৳{data.reduce((sum, s) => sum + s.total, 0)}</td>
                    <td className="p-4 text-right text-green-600">৳{data.reduce((sum, s) => sum + s.paid, 0)}</td>
                    <td className="p-4 text-right text-red-600">৳{data.reduce((sum, s) => sum + s.due, 0)}</td>
                  </tr>
                </tbody>
              </>
            )}

            {reportType === 'payment_methods' && (
              <>
                <thead>
                  <tr className="bg-slate-50 text-gray-500 text-sm uppercase tracking-wider">
                    <th className="p-4 font-medium">Payment Method</th>
                    <th className="p-4 font-medium text-right">Transactions</th>
                    <th className="p-4 font-medium text-right">Total Sales</th>
                    <th className="p-4 font-medium text-right">Total Paid</th>
                    <th className="p-4 font-medium text-right">Total Due</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loading ? <tr><td colSpan={5} className="p-8 text-center">Loading...</td></tr> : 
                   data.length === 0 ? <tr><td colSpan={5} className="p-8 text-center">No data found.</td></tr> :
                   data.map((d, i) => (
                    <tr key={i}>
                      <td className="p-4 font-medium capitalize">{d.method}</td>
                      <td className="p-4 text-right">{d.count}</td>
                      <td className="p-4 text-right font-medium">৳{d.total}</td>
                      <td className="p-4 text-right text-green-600">৳{d.paid}</td>
                      <td className="p-4 text-right text-red-600">৳{d.due}</td>
                    </tr>
                  ))}
                  {data.length > 0 && (
                    <tr className="bg-slate-50 font-bold">
                      <td className="p-4 text-right">Total:</td>
                      <td className="p-4 text-right">{data.reduce((sum, d) => sum + d.count, 0)}</td>
                      <td className="p-4 text-right">৳{data.reduce((sum, d) => sum + d.total, 0)}</td>
                      <td className="p-4 text-right text-green-600">৳{data.reduce((sum, d) => sum + d.paid, 0)}</td>
                      <td className="p-4 text-right text-red-600">৳{data.reduce((sum, d) => sum + d.due, 0)}</td>
                    </tr>
                  )}
                </tbody>
              </>
            )}

            {reportType === 'payments' && (
              <>
                <thead>
                  <tr className="bg-slate-50 text-gray-500 text-sm uppercase tracking-wider">
                    <th className="p-4 font-medium">Date</th>
                    <th className="p-4 font-medium">Type</th>
                    <th className="p-4 font-medium">Entity Name</th>
                    <th className="p-4 font-medium text-right">Amount</th>
                    <th className="p-4 font-medium text-right">Method</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loading ? <tr><td colSpan={5} className="p-8 text-center">Loading...</td></tr> : 
                   data.length === 0 ? <tr><td colSpan={5} className="p-8 text-center">No payments found.</td></tr> :
                   data.map(p => (
                    <tr key={p.id}>
                      <td className="p-4 text-sm">{new Date(p.date).toLocaleString()}</td>
                      <td className="p-4">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${p.type === 'customer_received' ? 'bg-green-50 text-green-700' : 'bg-blue-50 text-blue-700'}`}>
                          {p.type === 'customer_received' ? 'Customer Received' : 'Supplier Paid'}
                        </span>
                      </td>
                      <td className="p-4 font-medium">{p.entityName}</td>
                      <td className="p-4 text-right font-bold text-indigo-600">৳{p.amount}</td>
                      <td className="p-4 text-right capitalize">{p.method}</td>
                    </tr>
                  ))}
                  {data.length > 0 && (
                    <tr className="bg-slate-50 font-bold">
                      <td colSpan={3} className="p-4 text-right">Total:</td>
                      <td className="p-4 text-right text-indigo-600">৳{data.reduce((sum, p) => sum + p.amount, 0)}</td>
                      <td className="p-4"></td>
                    </tr>
                  )}
                </tbody>
              </>
            )}

            {reportType === 'stock' && (
              <>
                <thead>
                  <tr className="bg-slate-50 text-gray-500 text-sm uppercase tracking-wider">
                    <th className="p-4 font-medium">Product</th>
                    <th className="p-4 font-medium">Category</th>
                    <th className="p-4 font-medium text-right">Shop</th>
                    <th className="p-4 font-medium text-right">Godown 1</th>
                    <th className="p-4 font-medium text-right">Godown 2</th>
                    <th className="p-4 font-medium text-right">Total Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loading ? <tr><td colSpan={6} className="p-8 text-center">Loading...</td></tr> : 
                   data.length === 0 ? <tr><td colSpan={6} className="p-8 text-center">No products found.</td></tr> :
                   data.map(p => (
                    <tr key={p.id}>
                      <td className="p-4 font-medium">{p.name}</td>
                      <td className="p-4">{p.category}</td>
                      <td className="p-4 text-right">{p.stockShop || 0}</td>
                      <td className="p-4 text-right">{p.stockGodown1 || 0}</td>
                      <td className="p-4 text-right">{p.stockGodown2 || 0}</td>
                      <td className="p-4 text-right font-bold text-indigo-600">{(p.stockShop || 0) + (p.stockGodown1 || 0) + (p.stockGodown2 || 0)}</td>
                    </tr>
                  ))}
                  {data.length > 0 && (
                    <tr className="bg-slate-50 font-bold">
                      <td colSpan={2} className="p-4 text-right">Total:</td>
                      <td className="p-4 text-right">{data.reduce((sum, p) => sum + (p.stockShop || 0), 0)}</td>
                      <td className="p-4 text-right">{data.reduce((sum, p) => sum + (p.stockGodown1 || 0), 0)}</td>
                      <td className="p-4 text-right">{data.reduce((sum, p) => sum + (p.stockGodown2 || 0), 0)}</td>
                      <td className="p-4 text-right text-indigo-600">{data.reduce((sum, p) => sum + (p.stockShop || 0) + (p.stockGodown1 || 0) + (p.stockGodown2 || 0), 0)}</td>
                    </tr>
                  )}
                </tbody>
              </>
            )}

            {reportType === 'due' && (
              <>
                <thead>
                  <tr className="bg-slate-50 text-gray-500 text-sm uppercase tracking-wider">
                    <th className="p-4 font-medium">Type</th>
                    <th className="p-4 font-medium">Name</th>
                    <th className="p-4 font-medium text-right">Amount Due</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loading ? <tr><td colSpan={3} className="p-8 text-center">Loading...</td></tr> : 
                   data.length === 0 ? <tr><td colSpan={3} className="p-8 text-center">No dues found.</td></tr> :
                   data.map((d, i) => (
                    <tr key={i}>
                      <td className="p-4 font-medium">{d.type}</td>
                      <td className="p-4">{d.name}</td>
                      <td className={`p-4 text-right font-bold ${d.type.includes('Receivable') ? 'text-green-600' : 'text-red-600'}`}>৳{d.amount}</td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 font-bold">
                    <td colSpan={2} className="p-4 text-right">Total Receivable:</td>
                    <td className="p-4 text-right text-green-600">৳{data.filter(d => d.type.includes('Receivable')).reduce((sum, d) => sum + d.amount, 0)}</td>
                  </tr>
                  <tr className="bg-slate-50 font-bold">
                    <td colSpan={2} className="p-4 text-right">Total Payable:</td>
                    <td className="p-4 text-right text-red-600">৳{data.filter(d => d.type.includes('Payable')).reduce((sum, d) => sum + d.amount, 0)}</td>
                  </tr>
                </tbody>
              </>
            )}

            {reportType === 'transfers' && (
              <>
                <thead>
                  <tr className="bg-slate-50 text-gray-500 text-sm uppercase tracking-wider">
                    <th className="p-4 font-medium">Date</th>
                    <th className="p-4 font-medium">Product</th>
                    <th className="p-4 font-medium">From</th>
                    <th className="p-4 font-medium">To</th>
                    <th className="p-4 font-medium text-right">Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loading ? <tr><td colSpan={5} className="p-8 text-center">Loading...</td></tr> : 
                   data.length === 0 ? <tr><td colSpan={5} className="p-8 text-center">No transfers found.</td></tr> :
                   data.map(t => (
                    <tr key={t.id}>
                      <td className="p-4 text-sm">{new Date(t.date).toLocaleString()}</td>
                      <td className="p-4 font-medium">{t.productName}</td>
                      <td className="p-4 capitalize">{t.fromLocation}</td>
                      <td className="p-4 capitalize">{t.toLocation}</td>
                      <td className="p-4 text-right font-bold text-indigo-600">{t.quantity}</td>
                    </tr>
                  ))}
                </tbody>
              </>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
