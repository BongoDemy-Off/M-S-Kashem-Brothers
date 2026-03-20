import { useState, useEffect } from 'react';
import { collection, query, getDocs, addDoc, doc, updateDoc, deleteDoc, writeBatch, where, orderBy } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { Plus, Search, Edit2, Trash2, Package, AlertTriangle, CheckSquare, Square, X, History, DollarSign, XCircle } from 'lucide-react';

export default function Products() {
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [stockFilter, setStockFilter] = useState('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<any>(null);
  
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [isBulkStockModalOpen, setIsBulkStockModalOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [isAdjustStockModalOpen, setIsAdjustStockModalOpen] = useState(false);
  const [adjustStockProduct, setAdjustStockProduct] = useState<any>(null);
  const [adjustStockData, setAdjustStockData] = useState({
    location: 'Shop',
    quantityChange: 0
  });
  const [stockHistory, setStockHistory] = useState<any[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyProduct, setHistoryProduct] = useState<any>(null);
  const [bulkStockData, setBulkStockData] = useState({
    stockShop: 0,
    stockGodown1: 0,
    stockGodown2: 0
  });
  
  const [formData, setFormData] = useState({
    name: '',
    category: '',
    subCategory: '',
    variant: '',
    imageUrl: '',
    wholesalePrice: 0,
    retailPrice: 0,
    purchasePrice: 0,
    lowStockThreshold: 5,
    stockShop: 0,
    stockGodown1: 0,
    stockGodown2: 0
  });

  const fetchProducts = async () => {
    setLoading(true);
    try {
      const q = query(collection(db, 'products'));
      const snap = await getDocs(q);
      setProducts(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    } catch (error) {
      console.error("Error fetching products:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingProduct) {
        await updateDoc(doc(db, 'products', editingProduct.id), formData);
      } else {
        await addDoc(collection(db, 'products'), {
          ...formData,
          createdAt: new Date().toISOString(),
          createdBy: auth.currentUser?.uid
        });
      }
      setIsModalOpen(false);
      setEditingProduct(null);
      fetchProducts();
    } catch (error) {
      console.error("Error saving product:", error);
      alert("Failed to save product");
    }
  };

  const handleDelete = async (id: string) => {
    if (window.confirm("Are you sure you want to delete this product?")) {
      try {
        await deleteDoc(doc(db, 'products', id));
        fetchProducts();
      } catch (error) {
        console.error("Error deleting product:", error);
        alert("Failed to delete product");
      }
    }
  };

  const openEditModal = (product: any) => {
    setEditingProduct(product);
    setFormData({
      name: product.name,
      category: product.category || '',
      subCategory: product.subCategory || '',
      variant: product.variant || '',
      imageUrl: product.imageUrl || '',
      wholesalePrice: product.wholesalePrice || 0,
      retailPrice: product.retailPrice || 0,
      purchasePrice: product.purchasePrice || 0,
      lowStockThreshold: product.lowStockThreshold || 5,
      stockShop: product.stockShop || 0,
      stockGodown1: product.stockGodown1 || 0,
      stockGodown2: product.stockGodown2 || 0
    });
    setIsModalOpen(true);
  };

  const filteredProducts = products.filter(p => {
    const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
      p.category?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.variant?.toLowerCase().includes(searchQuery.toLowerCase());
    
    const totalStock = (p.stockShop || 0) + (p.stockGodown1 || 0) + (p.stockGodown2 || 0);
    const threshold = p.lowStockThreshold || 5;
    
    let matchesStock = true;
    if (stockFilter === 'in_stock') matchesStock = totalStock > threshold;
    else if (stockFilter === 'low_stock') matchesStock = totalStock > 0 && totalStock <= threshold;
    else if (stockFilter === 'out_of_stock') matchesStock = totalStock === 0;

    return matchesSearch && matchesStock;
  });

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedProducts(filteredProducts.map(p => p.id));
    } else {
      setSelectedProducts([]);
    }
  };

  const handleSelectProduct = (id: string) => {
    if (selectedProducts.includes(id)) {
      setSelectedProducts(selectedProducts.filter(pid => pid !== id));
    } else {
      setSelectedProducts([...selectedProducts, id]);
    }
  };

  const handleBulkDelete = async () => {
    if (window.confirm(`Are you sure you want to delete ${selectedProducts.length} products?`)) {
      setLoading(true);
      try {
        const batch = writeBatch(db);
        selectedProducts.forEach(id => {
          batch.delete(doc(db, 'products', id));
        });
        await batch.commit();
        setSelectedProducts([]);
        fetchProducts();
      } catch (error) {
        console.error("Error deleting products:", error);
        alert("Failed to delete products");
        setLoading(false);
      }
    }
  };

  const fetchStockHistory = async (product: any) => {
    setHistoryProduct(product);
    setIsHistoryModalOpen(true);
    setHistoryLoading(true);
    try {
      const q = query(
        collection(db, 'stockMovements'),
        where('productId', '==', product.id)
      );
      const snap = await getDocs(q);
      const movements = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      // Sort in memory since we might not have a composite index for productId + date
      movements.sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime());
      setStockHistory(movements);
    } catch (error) {
      console.error("Error fetching stock history:", error);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustStockProduct || adjustStockData.quantityChange === 0) return;
    
    setLoading(true);
    try {
      const batch = writeBatch(db);
      const productRef = doc(db, 'products', adjustStockProduct.id);
      
      let updateData: any = {};
      if (adjustStockData.location === 'Shop') {
        updateData.stockShop = (adjustStockProduct.stockShop || 0) + adjustStockData.quantityChange;
      } else if (adjustStockData.location === 'Godown 1') {
        updateData.stockGodown1 = (adjustStockProduct.stockGodown1 || 0) + adjustStockData.quantityChange;
      } else if (adjustStockData.location === 'Godown 2') {
        updateData.stockGodown2 = (adjustStockProduct.stockGodown2 || 0) + adjustStockData.quantityChange;
      }
      
      batch.update(productRef, updateData);

      // Record movement
      batch.set(doc(collection(db, 'stockMovements')), {
        productId: adjustStockProduct.id,
        productName: adjustStockProduct.name,
        action: 'manual_adjustment',
        quantityChange: adjustStockData.quantityChange,
        location: adjustStockData.location,
        date: new Date().toISOString(),
        userId: auth.currentUser?.uid
      });

      await batch.commit();
      setIsAdjustStockModalOpen(false);
      setAdjustStockProduct(null);
      setAdjustStockData({ location: 'Shop', quantityChange: 0 });
      fetchProducts();
    } catch (error) {
      console.error("Error adjusting stock:", error);
      alert("Failed to adjust stock");
      setLoading(false);
    }
  };

  const handleBulkStockUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const batch = writeBatch(db);
      selectedProducts.forEach(id => {
        const productRef = doc(db, 'products', id);
        const product = products.find(p => p.id === id);
        if (product) {
          batch.update(productRef, {
            stockShop: (product.stockShop || 0) + bulkStockData.stockShop,
            stockGodown1: (product.stockGodown1 || 0) + bulkStockData.stockGodown1,
            stockGodown2: (product.stockGodown2 || 0) + bulkStockData.stockGodown2
          });

          // Record movements
          const date = new Date().toISOString();
          if (bulkStockData.stockShop !== 0) {
            batch.set(doc(collection(db, 'stockMovements')), {
              productId: id,
              productName: product.name,
              action: 'bulk_update',
              quantityChange: bulkStockData.stockShop,
              location: 'Shop',
              date,
              userId: auth.currentUser?.uid
            });
          }
          if (bulkStockData.stockGodown1 !== 0) {
            batch.set(doc(collection(db, 'stockMovements')), {
              productId: id,
              productName: product.name,
              action: 'bulk_update',
              quantityChange: bulkStockData.stockGodown1,
              location: 'Godown 1',
              date,
              userId: auth.currentUser?.uid
            });
          }
          if (bulkStockData.stockGodown2 !== 0) {
            batch.set(doc(collection(db, 'stockMovements')), {
              productId: id,
              productName: product.name,
              action: 'bulk_update',
              quantityChange: bulkStockData.stockGodown2,
              location: 'Godown 2',
              date,
              userId: auth.currentUser?.uid
            });
          }
        }
      });
      await batch.commit();
      setIsBulkStockModalOpen(false);
      setSelectedProducts([]);
      setBulkStockData({ stockShop: 0, stockGodown1: 0, stockGodown2: 0 });
      fetchProducts();
    } catch (error) {
      console.error("Error updating stock:", error);
      alert("Failed to update stock");
      setLoading(false);
    }
  };

  const totalProducts = products.length;
  const totalInventoryValue = products.reduce((sum, p) => {
    const totalStock = (p.stockShop || 0) + (p.stockGodown1 || 0) + (p.stockGodown2 || 0);
    return sum + (totalStock * (p.purchasePrice || 0));
  }, 0);
  const lowStockCount = products.filter(p => {
    const totalStock = (p.stockShop || 0) + (p.stockGodown1 || 0) + (p.stockGodown2 || 0);
    return totalStock > 0 && totalStock <= (p.lowStockThreshold || 5);
  }).length;
  const outOfStockCount = products.filter(p => {
    const totalStock = (p.stockShop || 0) + (p.stockGodown1 || 0) + (p.stockGodown2 || 0);
    return totalStock === 0;
  }).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h1 className="text-2xl font-bold text-gray-900">Products & Inventory</h1>
        <button 
          onClick={() => {
            setEditingProduct(null);
            setFormData({
              name: '', category: '', subCategory: '', variant: '', imageUrl: '',
              wholesalePrice: 0, retailPrice: 0, purchasePrice: 0,
              lowStockThreshold: 5, stockShop: 0, stockGodown1: 0, stockGodown2: 0
            });
            setIsModalOpen(true);
          }}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition"
        >
          <Plus size={20} />
          Add Product
        </button>
      </div>

      {/* Inventory Summary Dashboard */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Package size={24} />
          </div>
          <div>
            <p className="text-sm font-medium text-gray-500">Total Products</p>
            <p className="text-2xl font-bold text-gray-900">{totalProducts}</p>
          </div>
        </div>
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <DollarSign size={24} />
          </div>
          <div>
            <p className="text-sm font-medium text-gray-500">Inventory Value</p>
            <p className="text-2xl font-bold text-gray-900">৳{totalInventoryValue.toLocaleString()}</p>
          </div>
        </div>
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
            <AlertTriangle size={24} />
          </div>
          <div>
            <p className="text-sm font-medium text-gray-500">Low Stock Alerts</p>
            <p className="text-2xl font-bold text-gray-900">{lowStockCount}</p>
          </div>
        </div>
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
            <XCircle size={24} />
          </div>
          <div>
            <p className="text-sm font-medium text-gray-500">Out of Stock</p>
            <p className="text-2xl font-bold text-gray-900">{outOfStockCount}</p>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="flex flex-col sm:flex-row gap-4 w-full sm:w-auto flex-1">
            <div className="relative max-w-md w-full">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
              <input 
                type="text"
                placeholder="Search by name, category, or variant..."
                className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <select
              className="w-full sm:w-48 p-2 bg-gray-50 border border-gray-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-gray-700"
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value)}
            >
              <option value="all">All Stock Status</option>
              <option value="in_stock">In Stock (Healthy)</option>
              <option value="low_stock">Low Stock</option>
              <option value="out_of_stock">Out of Stock</option>
            </select>
          </div>
          
          {selectedProducts.length > 0 && (
            <div className="flex items-center gap-3 bg-indigo-50 px-4 py-2 rounded-lg border border-indigo-100 w-full sm:w-auto">
              <span className="text-sm font-medium text-indigo-700 whitespace-nowrap">
                {selectedProducts.length} selected
              </span>
              <div className="h-4 w-px bg-indigo-200"></div>
              <button 
                onClick={() => setIsBulkStockModalOpen(true)}
                className="text-sm font-medium text-indigo-700 hover:text-indigo-800 transition-colors"
              >
                Update Stock
              </button>
              <div className="h-4 w-px bg-indigo-200"></div>
              <button 
                onClick={handleBulkDelete}
                className="text-sm font-medium text-red-600 hover:text-red-700 transition-colors"
              >
                Delete
              </button>
              <div className="h-4 w-px bg-indigo-200"></div>
              <button 
                onClick={() => setSelectedProducts([])}
                className="text-gray-500 hover:text-gray-700"
                title="Clear selection"
              >
                <X size={16} />
              </button>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 text-gray-500 text-sm uppercase tracking-wider">
                <th className="p-4 w-12 text-center">
                  <input 
                    type="checkbox" 
                    className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                    checked={filteredProducts.length > 0 && selectedProducts.length === filteredProducts.length}
                    onChange={handleSelectAll}
                  />
                </th>
                <th className="p-4 font-medium">Product Name</th>
                <th className="p-4 font-medium">Category</th>
                <th className="p-4 font-medium text-right">Prices (W/R)</th>
                <th className="p-4 font-medium text-center">Stock (Shop/G1/G2)</th>
                <th className="p-4 font-medium text-center">Total Stock</th>
                <th className="p-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-gray-500">Loading products...</td>
                </tr>
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-gray-500">No products found.</td>
                </tr>
              ) : (
                filteredProducts.map((product) => {
                  const totalStock = (product.stockShop || 0) + (product.stockGodown1 || 0) + (product.stockGodown2 || 0);
                  const isLowStock = totalStock <= (product.lowStockThreshold || 5);
                  const isSelected = selectedProducts.includes(product.id);

                  return (
                    <tr key={product.id} className={`hover:bg-gray-50 transition-colors ${isSelected ? 'bg-indigo-50/30' : ''}`}>
                      <td className="p-4 text-center">
                        <input 
                          type="checkbox" 
                          className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                          checked={isSelected}
                          onChange={() => handleSelectProduct(product.id)}
                        />
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-3">
                          {product.imageUrl ? (
                            <img src={product.imageUrl} alt={product.name} className="w-10 h-10 rounded-lg object-cover border border-gray-200 shrink-0" referrerPolicy="no-referrer" />
                          ) : (
                            <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${isLowStock ? 'bg-red-50 text-red-600' : 'bg-indigo-50 text-indigo-600'}`}>
                              <Package size={20} />
                            </div>
                          )}
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="font-medium text-gray-900">{product.name}</p>
                              {isLowStock && (
                                <span className="relative flex h-2.5 w-2.5" title="Low Stock">
                                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500"></span>
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-gray-500">{product.variant}</p>
                          </div>
                        </div>
                      </td>
                      <td className="p-4">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-800">
                          {product.category}
                        </span>
                      </td>
                      <td className="p-4 text-right">
                        <p className="text-sm font-medium text-gray-900">৳{product.wholesalePrice} / ৳{product.retailPrice}</p>
                        <p className="text-xs text-gray-500">Cost: ৳{product.purchasePrice}</p>
                      </td>
                      <td className="p-4 text-center text-sm text-gray-600">
                        {product.stockShop || 0} / {product.stockGodown1 || 0} / {product.stockGodown2 || 0}
                      </td>
                      <td className="p-4 text-center">
                        <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-sm font-medium ${isLowStock ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>
                          {isLowStock && <AlertTriangle size={14} />}
                          {totalStock}
                        </div>
                      </td>
                      <td className="p-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button onClick={() => {
                            setAdjustStockProduct(product);
                            setAdjustStockData({ location: 'Shop', quantityChange: 0 });
                            setIsAdjustStockModalOpen(true);
                          }} className="p-2 text-gray-400 hover:text-emerald-600 rounded-lg hover:bg-emerald-50 transition-colors" title="Adjust Stock">
                            <Package size={18} />
                          </button>
                          <button onClick={() => fetchStockHistory(product)} className="p-2 text-gray-400 hover:text-blue-600 rounded-lg hover:bg-blue-50 transition-colors" title="View History">
                            <History size={18} />
                          </button>
                          <button onClick={() => openEditModal(product)} className="p-2 text-gray-400 hover:text-indigo-600 rounded-lg hover:bg-indigo-50 transition-colors" title="Edit">
                            <Edit2 size={18} />
                          </button>
                          <button onClick={() => handleDelete(product.id)} className="p-2 text-gray-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors" title="Delete">
                            <Trash2 size={18} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center sticky top-0 bg-white z-10">
              <h2 className="text-xl font-bold text-gray-900">{editingProduct ? 'Edit Product' : 'Add New Product'}</h2>
              <button onClick={() => setIsModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                <Trash2 size={24} className="hidden" /> {/* Placeholder for close icon, using text for now */}
                &times;
              </button>
            </div>
            
            <form onSubmit={handleSubmit} className="p-6 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">Product Name *</label>
                  <input required type="text" className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} />
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">Category *</label>
                  <input required type="text" className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" value={formData.category} onChange={e => setFormData({...formData, category: e.target.value})} />
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">Sub-Category</label>
                  <input type="text" className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" value={formData.subCategory} onChange={e => setFormData({...formData, subCategory: e.target.value})} />
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">Variant (Color/Size/Brand)</label>
                  <input type="text" className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" value={formData.variant} onChange={e => setFormData({...formData, variant: e.target.value})} />
                </div>
                <div className="space-y-1 md:col-span-2">
                  <label className="text-sm font-medium text-gray-700">Image URL</label>
                  <input type="url" placeholder="https://example.com/image.jpg" className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" value={formData.imageUrl} onChange={e => setFormData({...formData, imageUrl: e.target.value})} />
                </div>
              </div>

              <div className="border-t border-gray-100 pt-6">
                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-4">Pricing</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="space-y-1">
                    <label className="text-sm font-medium text-gray-700">Purchase Price</label>
                    <input type="number" className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" value={formData.purchasePrice} onChange={e => setFormData({...formData, purchasePrice: Number(e.target.value)})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium text-gray-700">Wholesale Price *</label>
                    <input required type="number" className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" value={formData.wholesalePrice} onChange={e => setFormData({...formData, wholesalePrice: Number(e.target.value)})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium text-gray-700">Retail Price *</label>
                    <input required type="number" className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" value={formData.retailPrice} onChange={e => setFormData({...formData, retailPrice: Number(e.target.value)})} />
                  </div>
                </div>
              </div>

              <div className="border-t border-gray-100 pt-6">
                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-4">Inventory</h3>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                  <div className="space-y-1">
                    <label className="text-sm font-medium text-gray-700">Shop Stock</label>
                    <input type="number" className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" value={formData.stockShop} onChange={e => setFormData({...formData, stockShop: Number(e.target.value)})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium text-gray-700">Godown 1 Stock</label>
                    <input type="number" className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" value={formData.stockGodown1} onChange={e => setFormData({...formData, stockGodown1: Number(e.target.value)})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium text-gray-700">Godown 2 Stock</label>
                    <input type="number" className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" value={formData.stockGodown2} onChange={e => setFormData({...formData, stockGodown2: Number(e.target.value)})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium text-gray-700">Low Stock Alert</label>
                    <input type="number" className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" value={formData.lowStockThreshold} onChange={e => setFormData({...formData, lowStockThreshold: Number(e.target.value)})} />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-6 border-t border-gray-100">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-6 py-2.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors">
                  Cancel
                </button>
                <button type="submit" className="px-6 py-2.5 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors">
                  {editingProduct ? 'Update Product' : 'Save Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Adjust Stock Modal */}
      {isAdjustStockModalOpen && adjustStockProduct && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center">
              <h2 className="text-xl font-bold text-gray-900">Adjust Stock</h2>
              <button onClick={() => setIsAdjustStockModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X size={24} />
              </button>
            </div>
            
            <form onSubmit={handleAdjustStock} className="p-6 space-y-6">
              <div className="bg-gray-50 p-4 rounded-lg border border-gray-200">
                <p className="font-medium text-gray-900">{adjustStockProduct.name}</p>
                <p className="text-sm text-gray-500">
                  Current Stock: Shop ({adjustStockProduct.stockShop || 0}) • G1 ({adjustStockProduct.stockGodown1 || 0}) • G2 ({adjustStockProduct.stockGodown2 || 0})
                </p>
              </div>

              <div className="space-y-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">Location</label>
                  <select 
                    className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                    value={adjustStockData.location}
                    onChange={e => setAdjustStockData({...adjustStockData, location: e.target.value})}
                  >
                    <option value="Shop">Shop</option>
                    <option value="Godown 1">Godown 1</option>
                    <option value="Godown 2">Godown 2</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">Quantity Change (+/-)</label>
                  <input 
                    type="number" 
                    required
                    placeholder="e.g., 5 or -3"
                    className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                    value={adjustStockData.quantityChange || ''}
                    onChange={e => setAdjustStockData({...adjustStockData, quantityChange: Number(e.target.value)})}
                  />
                  <p className="text-xs text-gray-500 mt-1">Use positive numbers to add stock, negative to reduce.</p>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-6 border-t border-gray-100">
                <button type="button" onClick={() => setIsAdjustStockModalOpen(false)} className="px-6 py-2.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors">
                  Cancel
                </button>
                <button type="submit" disabled={loading} className="px-6 py-2.5 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50">
                  {loading ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Stock Update Modal */}
      {isBulkStockModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center">
              <h2 className="text-xl font-bold text-gray-900">Bulk Update Stock</h2>
              <button onClick={() => setIsBulkStockModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                &times;
              </button>
            </div>
            
            <form onSubmit={handleBulkStockUpdate} className="p-6 space-y-6">
              <p className="text-sm text-gray-600">
                Add or subtract stock for {selectedProducts.length} selected products. Use negative numbers to reduce stock.
              </p>
              
              <div className="space-y-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">Shop Stock Adjustment</label>
                  <input type="number" className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" value={bulkStockData.stockShop} onChange={e => setBulkStockData({...bulkStockData, stockShop: Number(e.target.value)})} />
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">Godown 1 Stock Adjustment</label>
                  <input type="number" className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" value={bulkStockData.stockGodown1} onChange={e => setBulkStockData({...bulkStockData, stockGodown1: Number(e.target.value)})} />
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">Godown 2 Stock Adjustment</label>
                  <input type="number" className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" value={bulkStockData.stockGodown2} onChange={e => setBulkStockData({...bulkStockData, stockGodown2: Number(e.target.value)})} />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-6 border-t border-gray-100">
                <button type="button" onClick={() => setIsBulkStockModalOpen(false)} className="px-6 py-2.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors">
                  Cancel
                </button>
                <button type="submit" disabled={loading} className="px-6 py-2.5 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50">
                  {loading ? 'Updating...' : 'Update Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock History Modal */}
      {isHistoryModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center shrink-0">
              <div>
                <h2 className="text-xl font-bold text-gray-900">Stock History</h2>
                <p className="text-sm text-gray-500 mt-1">{historyProduct?.name} {historyProduct?.variant ? `(${historyProduct.variant})` : ''}</p>
              </div>
              <button onClick={() => setIsHistoryModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                &times;
              </button>
            </div>
            
            <div className="p-6 overflow-y-auto flex-1">
              {historyLoading ? (
                <div className="text-center py-8 text-gray-500">Loading history...</div>
              ) : stockHistory.length === 0 ? (
                <div className="text-center py-8 text-gray-500">No stock movements recorded for this product.</div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-gray-500 text-sm uppercase tracking-wider">
                      <th className="p-3 font-medium">Date</th>
                      <th className="p-3 font-medium">Action</th>
                      <th className="p-3 font-medium">Location</th>
                      <th className="p-3 font-medium text-right">Quantity Change</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {stockHistory.map((movement) => (
                      <tr key={movement.id} className="hover:bg-gray-50">
                        <td className="p-3 text-sm text-gray-900">
                          {new Date(movement.date).toLocaleString()}
                        </td>
                        <td className="p-3 text-sm">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium capitalize
                            ${movement.action === 'sale' ? 'bg-red-100 text-red-800' : 
                              movement.action === 'purchase' ? 'bg-green-100 text-green-800' : 
                              'bg-blue-100 text-blue-800'}`}>
                            {movement.action.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="p-3 text-sm text-gray-600">
                          {movement.location}
                        </td>
                        <td className="p-3 text-sm font-medium text-right">
                          <span className={movement.quantityChange > 0 ? 'text-green-600' : movement.quantityChange < 0 ? 'text-red-600' : 'text-gray-600'}>
                            {movement.quantityChange > 0 ? '+' : ''}{movement.quantityChange}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
