import React, { useEffect, useState } from 'react';
import { collection, query, where, getDocs, orderBy, limit } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { format, startOfDay, endOfDay, startOfMonth, endOfMonth, subDays, eachDayOfInterval } from 'date-fns';
import { DollarSign, ShoppingCart, Users, Package, TrendingUp, TrendingDown, Clock, AlertTriangle, ArrowRight, UserMinus, Trophy, PieChart as PieChartIcon, PlusCircle, ArrowLeftRight, FileText, RefreshCw } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';

export default function Dashboard() {
  const [stats, setStats] = useState({
    dailySales: 0,
    dailyProfit: 0,
    monthlySales: 0,
    monthlyProfit: 0,
    totalReceivable: 0,
    totalPayable: 0,
    totalProducts: 0,
    lowStockItems: 0
  });
  const [salesData, setSalesData] = useState<any[]>([]);
  const [recentSales, setRecentSales] = useState<any[]>([]);
  const [lowStockProducts, setLowStockProducts] = useState<any[]>([]);
  const [topDebtors, setTopDebtors] = useState<any[]>([]);
  const [topProducts, setTopProducts] = useState<any[]>([]);
  const [categoryData, setCategoryData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const { t, currentLang } = useLanguage();

  const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899', '#14b8a6'];

  useEffect(() => {
    const fetchStats = async () => {
      setLoading(true);
      try {
        const today = new Date();
        const startToday = startOfDay(today).toISOString();
        const endToday = endOfDay(today).toISOString();
        const startMonth = startOfMonth(today).toISOString();
        const endMonth = endOfMonth(today).toISOString();

        // Products (Fetch first to get purchase prices for profit calculation)
        const prodQuery = query(collection(db, 'products'));
        const prodSnap = await getDocs(prodQuery);
        const totalProducts = prodSnap.size;
        const productCosts: Record<string, number> = {};
        const productCategories: Record<string, string> = {};
        let lowStock = 0;
        const lowStockArray: any[] = [];

        prodSnap.docs.forEach(doc => {
          const data = doc.data();
          productCosts[doc.id] = data.purchasePrice || 0;
          productCategories[doc.id] = data.category || 'Uncategorized';
          const totalStock = (data.stockShop || 0) + (data.stockGodown1 || 0) + (data.stockGodown2 || 0);
          if (totalStock <= (data.lowStockThreshold || 5)) {
            lowStock++;
            lowStockArray.push({ id: doc.id, ...data, totalStock });
          }
        });

        // Sort low stock by totalStock ascending and limit to 5
        lowStockArray.sort((a, b) => a.totalStock - b.totalStock);
        setLowStockProducts(lowStockArray.slice(0, 5));

        // Daily Sales & Profit
        const dailyQuery = query(
          collection(db, 'sales'),
          where('date', '>=', startToday),
          where('date', '<=', endToday)
        );
        const dailySnap = await getDocs(dailyQuery);
        let dailyTotal = 0;
        let dailyProfit = 0;
        dailySnap.docs.forEach(doc => {
          const data = doc.data();
          dailyTotal += data.total;
          
          let cost = 0;
          (data.items || []).forEach((item: any) => {
            cost += (productCosts[item.productId] || 0) * item.qty;
          });
          dailyProfit += (data.total - cost);
        });

        // Monthly Sales & Profit & Insights
        const monthlyQuery = query(
          collection(db, 'sales'),
          where('date', '>=', startMonth),
          where('date', '<=', endMonth)
        );
        const monthlySnap = await getDocs(monthlyQuery);
        let monthlyTotal = 0;
        let monthlyProfit = 0;
        
        const productStats: Record<string, { name: string; qty: number; revenue: number }> = {};
        const categoryStats: Record<string, number> = {};

        monthlySnap.docs.forEach(doc => {
          const data = doc.data();
          monthlyTotal += data.total;
          
          let cost = 0;
          (data.items || []).forEach((item: any) => {
            cost += (productCosts[item.productId] || 0) * item.qty;
            
            // Top Products
            if (!productStats[item.productId]) {
              productStats[item.productId] = { name: item.name, qty: 0, revenue: 0 };
            }
            productStats[item.productId].qty += item.qty;
            productStats[item.productId].revenue += item.total;

            // Category Sales
            const cat = productCategories[item.productId] || 'Uncategorized';
            categoryStats[cat] = (categoryStats[cat] || 0) + item.total;
          });
          monthlyProfit += (data.total - cost);
        });

        const topProductsArray = Object.values(productStats)
          .sort((a, b) => b.qty - a.qty)
          .slice(0, 5);
        setTopProducts(topProductsArray);

        const categoryDataArray = Object.keys(categoryStats).map(key => ({
          name: key,
          value: categoryStats[key]
        })).sort((a, b) => b.value - a.value);
        setCategoryData(categoryDataArray);

        // Customers Receivable
        const custQuery = query(collection(db, 'customers'));
        const custSnap = await getDocs(custQuery);
        const customersData = custSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        const receivable = customersData.reduce((sum, c: any) => sum + (c.totalDue || 0), 0);
        
        // Top Debtors
        const debtors = customersData
          .filter((c: any) => (c.totalDue || 0) > 0)
          .sort((a: any, b: any) => (b.totalDue || 0) - (a.totalDue || 0))
          .slice(0, 5);
        setTopDebtors(debtors);

        // Suppliers Payable
        const suppQuery = query(collection(db, 'suppliers'));
        const suppSnap = await getDocs(suppQuery);
        const payable = suppSnap.docs.reduce((sum, doc) => sum + ((doc.data() as any).totalDue || 0), 0);

        setStats({
          dailySales: dailyTotal,
          dailyProfit,
          monthlySales: monthlyTotal,
          monthlyProfit,
          totalReceivable: receivable,
          totalPayable: payable,
          totalProducts,
          lowStockItems: lowStock
        });

        // Weekly Sales Chart Data
        const sevenDaysAgo = startOfDay(subDays(today, 6));
        const weeklyQuery = query(
          collection(db, 'sales'),
          where('date', '>=', sevenDaysAgo.toISOString()),
          where('date', '<=', endToday)
        );
        const weeklySnap = await getDocs(weeklyQuery);
        
        // Initialize last 7 days array
        const last7Days = eachDayOfInterval({ start: sevenDaysAgo, end: today });
        const chartDataMap: Record<string, number> = {};
        last7Days.forEach(day => {
          const label = currentLang === 'bn' 
            ? day.toLocaleDateString('bn-BD', { month: 'short', day: 'numeric' })
            : format(day, 'MMM dd');
          chartDataMap[label] = 0;
        });

        weeklySnap.docs.forEach(doc => {
          const data = doc.data();
          const dayStr = currentLang === 'bn'
            ? new Date(data.date).toLocaleDateString('bn-BD', { month: 'short', day: 'numeric' })
            : format(new Date(data.date), 'MMM dd');
          if (chartDataMap[dayStr] !== undefined) {
            chartDataMap[dayStr] += data.total;
          }
        });

        const chartData = Object.keys(chartDataMap).map(key => ({
          name: key,
          sales: chartDataMap[key]
        }));
        
        setSalesData(chartData);

        // Recent Sales
        const recentSalesQuery = query(
          collection(db, 'sales'),
          orderBy('date', 'desc'),
          limit(5)
        );
        const recentSalesSnap = await getDocs(recentSalesQuery);
        setRecentSales(recentSalesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })));

      } catch (error) {
        console.error("Error fetching dashboard stats:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchStats();
  }, [refreshKey]);

  const handleRefresh = () => setRefreshKey(prev => prev + 1);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return t('welcome_morning');
    if (hour < 18) return t('welcome_afternoon');
    return t('welcome_evening');
  };

  const userName = auth.currentUser?.displayName || t('user');

  if (loading && refreshKey === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-64 space-y-4">
        <div className="w-12 h-12 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin"></div>
        <p className="text-indigo-600 font-medium">{t('loading')}</p>
      </div>
    );
  }

  const statCards = [
    { 
      title: t('todays_sales'), 
      value: `৳${stats.dailySales.toLocaleString(currentLang === 'bn' ? 'bn-BD' : undefined)}`, 
      subtitle: `${t('profit')}: ৳${stats.dailyProfit.toLocaleString(currentLang === 'bn' ? 'bn-BD' : undefined)}`,
      icon: DollarSign, 
      color: 'bg-emerald-500',
      borderColor: 'border-emerald-500',
      ringColor: 'ring-emerald-100'
    },
    { 
      title: t('monthly_sales'), 
      value: `৳${stats.monthlySales.toLocaleString(currentLang === 'bn' ? 'bn-BD' : undefined)}`, 
      subtitle: `${t('profit')}: ৳${stats.monthlyProfit.toLocaleString(currentLang === 'bn' ? 'bn-BD' : undefined)}`,
      icon: TrendingUp, 
      color: 'bg-blue-500',
      borderColor: 'border-blue-500',
      ringColor: 'ring-blue-100'
    },
    { 
      title: t('total_receivable'), 
      value: `৳${stats.totalReceivable.toLocaleString(currentLang === 'bn' ? 'bn-BD' : undefined)}`, 
      subtitle: t('from_customers'),
      icon: Users, 
      color: 'bg-amber-500',
      borderColor: 'border-amber-500',
      ringColor: 'ring-amber-100'
    },
    { 
      title: t('total_payable'), 
      value: `৳${stats.totalPayable.toLocaleString(currentLang === 'bn' ? 'bn-BD' : undefined)}`, 
      subtitle: t('to_suppliers'),
      icon: TrendingDown, 
      color: 'bg-rose-500',
      borderColor: 'border-rose-500',
      ringColor: 'ring-rose-100'
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{getGreeting()}, {userName}! 👋</h1>
          <p className="text-sm text-gray-500 mt-1">{t('welcome_subtitle')}</p>
        </div>
        <div className="flex items-center gap-3">
          <button 
            onClick={handleRefresh}
            disabled={loading}
            className="flex items-center gap-2 px-3 py-2 bg-white border border-gray-200 rounded-lg text-sm font-medium text-gray-600 hover:bg-gray-50 hover:text-gray-900 transition-colors shadow-sm disabled:opacity-50"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            {t('refresh')}
          </button>
          <span className="hidden sm:inline-block text-sm text-gray-500 bg-white px-3 py-2 rounded-lg shadow-sm border border-gray-100">
            {currentLang === 'bn' ? new Date().toLocaleDateString('bn-BD', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) : format(new Date(), 'EEEE, MMMM d, yyyy')}
          </span>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Link to="/pos" className="relative flex items-center justify-center gap-2 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white p-4 rounded-xl shadow-md hover:shadow-lg transition-all font-medium overflow-hidden group">
          <div className="absolute inset-0 bg-white/20 animate-pulse rounded-xl"></div>
          <ShoppingCart size={20} className="relative z-10" />
          <span className="relative z-10">{t('new_sale')}</span>
        </Link>
        <Link to="/products" className="flex items-center justify-center gap-2 bg-white hover:bg-indigo-50/40 text-gray-700 border border-gray-200 p-4 rounded-xl shadow-sm hover:shadow-md transition-all font-medium">
          <Package size={20} className="text-indigo-500" />
          {t('add_product')}
        </Link>
        <Link to="/stock-transfer" className="flex items-center justify-center gap-2 bg-white hover:bg-indigo-50/40 text-gray-700 border border-gray-200 p-4 rounded-xl shadow-sm hover:shadow-md transition-all font-medium">
          <ArrowLeftRight size={20} className="text-emerald-500" />
          {t('stock_transfer_btn')}
        </Link>
        <Link to="/reports" className="flex items-center justify-center gap-2 bg-white hover:bg-indigo-50/40 text-gray-700 border border-gray-200 p-4 rounded-xl shadow-sm hover:shadow-md transition-all font-medium">
          <FileText size={20} className="text-blue-500" />
          {t('view_reports')}
        </Link>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {statCards.map((stat, idx) => (
          <div key={idx} className={`bg-white rounded-2xl p-6 shadow-sm hover:shadow-md transition-all border border-gray-100 border-t-4 ${stat.borderColor} flex items-center gap-4`}>
            <div className={`${stat.color} p-4 rounded-xl text-white ring-4 ${stat.ringColor}`}>
              <stat.icon size={24} />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-500">{stat.title}</p>
              <p className="text-2xl font-bold text-gray-900">{stat.value}</p>
              <p className="text-xs font-medium text-gray-400 mt-1">{stat.subtitle}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Chart */}
        <div className="lg:col-span-2 bg-white rounded-2xl p-6 shadow-sm hover:shadow-md transition-all border border-gray-100">
          <h2 className="text-lg font-bold text-gray-900 mb-4">{t('weekly_overview')}</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={salesData}>
                <defs>
                  <linearGradient id="colorSales" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.8}/>
                    <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0.8}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#64748b' }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: '#64748b' }} tickFormatter={(value) => `৳${value.toLocaleString(currentLang === 'bn' ? 'bn-BD' : undefined)}`} />
                <Tooltip 
                  cursor={{ fill: '#f8fafc' }}
                  contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                  formatter={(value: number) => [`৳${value.toLocaleString(currentLang === 'bn' ? 'bn-BD' : undefined)}`, t('sales')]}
                />
                <Bar dataKey="sales" fill="url(#colorSales)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Inventory Summary */}
        <div className="bg-white rounded-2xl p-6 shadow-sm hover:shadow-md transition-all border border-gray-100">
          <h2 className="text-lg font-bold text-gray-900 mb-4">{t('inventory_summary')}</h2>
          <div className="space-y-4">
            <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-indigo-100 text-indigo-600 rounded-lg">
                  <Package size={20} />
                </div>
                <span className="font-medium text-gray-700">{t('total_products')}</span>
              </div>
              <span className="text-xl font-bold text-gray-900">{currentLang === 'bn' ? stats.totalProducts.toLocaleString('bn-BD') : stats.totalProducts}</span>
            </div>
            
            <div className="flex items-center justify-between p-4 bg-rose-50 rounded-xl">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-rose-100 text-rose-600 rounded-lg">
                  <ShoppingCart size={20} />
                </div>
                <span className="font-medium text-gray-700">{t('low_stock_items')}</span>
              </div>
              <span className="text-xl font-bold text-rose-600">{currentLang === 'bn' ? stats.lowStockItems.toLocaleString('bn-BD') : stats.lowStockItems}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Transactions */}
        <div className="bg-white rounded-2xl p-6 shadow-sm hover:shadow-md transition-all border border-gray-100">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <Clock size={20} className="text-indigo-500" />
              {t('recent_transactions')}
            </h2>
            <Link to="/sales-history" className="text-sm font-medium text-indigo-600 hover:text-indigo-700 flex items-center gap-1">
              {t('view_all')} <ArrowRight size={16} />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 text-gray-500 text-xs uppercase tracking-wider">
                  <th className="p-3 font-medium rounded-l-lg">{t('date')}</th>
                  <th className="p-3 font-medium">{t('customer')}</th>
                  <th className="p-3 font-medium text-right">{t('amount')}</th>
                  <th className="p-3 font-medium text-center rounded-r-lg">{t('status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {recentSales.map((sale) => (
                  <tr key={sale.id} className="hover:bg-indigo-50/40 transition-colors">
                    <td className="p-3 text-sm text-gray-600">
                      {currentLang === 'bn' ? new Date(sale.date).toLocaleDateString('bn-BD') : format(new Date(sale.date), 'MMM dd, hh:mm a')}
                    </td>
                    <td className="p-3 text-sm font-medium text-gray-900">
                      {sale.customerName || t('walkin_customer')}
                    </td>
                    <td className="p-3 text-sm font-bold text-gray-900 text-right">
                      ৳{currentLang === 'bn' ? sale.total.toLocaleString('bn-BD') : sale.total.toLocaleString()}
                    </td>
                    <td className="p-3 text-center">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                        sale.due > 0 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
                      }`}>
                        {sale.due > 0 ? t('due') : t('paid')}
                      </span>
                    </td>
                  </tr>
                ))}
                {recentSales.length === 0 && (
                  <tr>
                    <td colSpan={4} className="p-4 text-center text-sm text-gray-500">{t('no_transactions')}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Low Stock Alerts */}
        <div className="bg-white rounded-2xl p-6 shadow-sm hover:shadow-md transition-all border border-gray-100">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <AlertTriangle size={20} className="text-rose-500" />
              {t('low_stock_alerts')}
            </h2>
            <Link to="/products" className="text-sm font-medium text-indigo-600 hover:text-indigo-700 flex items-center gap-1">
              {t('manage_inventory')} <ArrowRight size={16} />
            </Link>
          </div>
          <div className="space-y-3">
            {lowStockProducts.map((product) => (
              <div key={product.id} className="flex items-center justify-between p-3 bg-rose-50/50 border border-rose-100 rounded-xl">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-white rounded-lg shadow-sm">
                    <Package size={18} className="text-rose-500" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-gray-900">{product.name}</p>
                    <p className="text-xs text-gray-500">{product.variant || t(product.category)}</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-rose-600">{currentLang === 'bn' ? product.totalStock.toLocaleString('bn-BD') : product.totalStock} {t('in_stock')}</p>
                  <p className="text-xs text-gray-500">{t('low_stock_threshold')}: {currentLang === 'bn' ? (product.lowStockThreshold || 5).toLocaleString('bn-BD') : (product.lowStockThreshold || 5)}</p>
                </div>
              </div>
            ))}
            {lowStockProducts.length === 0 && (
              <div className="p-6 text-center text-gray-500 bg-slate-50 rounded-xl border border-slate-100">
                <Package size={24} className="mx-auto mb-2 text-gray-400" />
                <p className="text-sm font-medium">{t('all_stocked')}</p>
              </div>
            )}
          </div>
        </div>

        {/* Top Debtors */}
        <div className="bg-white rounded-2xl p-6 shadow-sm hover:shadow-md transition-all border border-gray-100">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <UserMinus size={20} className="text-amber-500" />
              {t('top_debtors')}
            </h2>
            <Link to="/customers" className="text-sm font-medium text-indigo-600 hover:text-indigo-700 flex items-center gap-1">
              {t('view_all')} <ArrowRight size={16} />
            </Link>
          </div>
          <div className="space-y-3">
            {topDebtors.map((customer) => (
              <div key={customer.id} className="flex items-center justify-between p-3 bg-amber-50/50 border border-amber-100 rounded-xl">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-white rounded-lg shadow-sm">
                    <Users size={18} className="text-amber-500" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-gray-900">{customer.name}</p>
                    <p className="text-xs text-gray-500">{customer.phone || t('no_phone')}</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-amber-600">৳{currentLang === 'bn' ? customer.totalDue?.toLocaleString('bn-BD') : customer.totalDue?.toLocaleString()}</p>
                  <p className="text-xs text-gray-500">{t('pending_due')}</p>
                </div>
              </div>
            ))}
            {topDebtors.length === 0 && (
              <div className="p-6 text-center text-gray-500 bg-slate-50 rounded-xl border border-slate-100">
                <Users size={24} className="mx-auto mb-2 text-gray-400" />
                <p className="text-sm font-medium">{t('no_pending_dues')}</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Business Insights */}
      <div className="mt-8">
        <h2 className="text-xl font-bold text-gray-900 mb-6">{t('business_insights')}</h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Top Selling Products */}
          <div className="bg-white rounded-2xl p-6 shadow-sm hover:shadow-md transition-all border border-gray-100">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <Trophy size={20} className="text-yellow-500" />
                {t('top_selling')}
              </h2>
              <Link to="/products" className="text-sm font-medium text-indigo-600 hover:text-indigo-700 flex items-center gap-1">
                {t('view_all')} <ArrowRight size={16} />
              </Link>
            </div>
            <div className="space-y-3">
              {topProducts.map((product, idx) => (
                <div key={idx} className="flex items-center justify-between p-3 bg-slate-50 border border-slate-100 rounded-xl">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center font-bold text-sm">
                      #{currentLang === 'bn' ? (idx + 1).toLocaleString('bn-BD') : idx + 1}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-gray-900">{product.name}</p>
                      <p className="text-xs text-gray-500">{currentLang === 'bn' ? product.qty.toLocaleString('bn-BD') : product.qty} {t('units_sold')}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-gray-900">৳{currentLang === 'bn' ? product.revenue.toLocaleString('bn-BD') : product.revenue.toLocaleString()}</p>
                    <p className="text-xs text-gray-500">{t('revenue')}</p>
                  </div>
                </div>
              ))}
              {topProducts.length === 0 && (
                <div className="p-6 text-center text-gray-500 bg-slate-50 rounded-xl border border-slate-100">
                  <Package size={24} className="mx-auto mb-2 text-gray-400" />
                  <p className="text-sm font-medium">{t('no_sales_data')}</p>
                </div>
              )}
            </div>
          </div>

          {/* Sales by Category */}
          <div className="bg-white rounded-2xl p-6 shadow-sm hover:shadow-md transition-all border border-gray-100">
            <div className="flex items-center mb-4">
              <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <PieChartIcon size={20} className="text-indigo-500" />
                {t('sales_by_category')}
              </h2>
            </div>
            <div className="h-72 flex items-center justify-center">
              {categoryData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryData}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={80}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {categoryData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip 
                      formatter={(value: number) => `৳${value.toLocaleString(currentLang === 'bn' ? 'bn-BD' : undefined)}`}
                      contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="text-center text-gray-500">
                  <PieChartIcon size={32} className="mx-auto mb-2 text-gray-400" />
                  <p className="text-sm font-medium">{t('no_category_data')}</p>
                </div>
              )}
            </div>
            {/* Legend */}
            {categoryData.length > 0 && (
              <div className="flex flex-wrap justify-center gap-4 mt-4">
                {categoryData.map((entry, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full" style={{ backgroundColor: COLORS[index % COLORS.length] }}></div>
                    <span className="text-xs text-gray-600">{t(entry.name.toLowerCase()) || entry.name}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
