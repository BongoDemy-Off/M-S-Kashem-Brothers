import { useState, useEffect } from 'react';
import { collection, query, getDocs, doc, updateDoc, addDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { Search, UserCircle, CheckCircle, XCircle, Calendar, DollarSign } from 'lucide-react';

export default function HR() {
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  
  const [activeTab, setActiveTab] = useState<'staff' | 'attendance' | 'salary'>('staff');

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const q = query(collection(db, 'users'));
      const snap = await getDocs(q);
      setUsers(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    } catch (error) {
      console.error("Error fetching users:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const handleRoleUpdate = async (userId: string, newRole: string) => {
    try {
      await updateDoc(doc(db, 'users', userId), { role: newRole });
      fetchUsers();
    } catch (error) {
      console.error("Error updating role:", error);
      alert("Failed to update role");
    }
  };

  const handleStatusUpdate = async (userId: string, newStatus: string) => {
    try {
      await updateDoc(doc(db, 'users', userId), { status: newStatus });
      fetchUsers();
    } catch (error) {
      console.error("Error updating status:", error);
      alert("Failed to update status");
    }
  };

  const markAttendance = async (userId: string, userName: string, status: string) => {
    try {
      await addDoc(collection(db, 'attendance'), {
        userId,
        userName,
        date: new Date().toISOString(),
        status
      });
      alert(`Attendance marked as ${status} for ${userName}`);
    } catch (error) {
      console.error("Error marking attendance:", error);
    }
  };

  const paySalary = async (userId: string, userName: string) => {
    const amount = prompt(`Enter salary amount for ${userName}:`);
    if (!amount || isNaN(Number(amount))) return;
    
    try {
      await addDoc(collection(db, 'salaries'), {
        userId,
        userName,
        month: new Date().toISOString().slice(0, 7), // YYYY-MM
        amount: Number(amount),
        paidDate: new Date().toISOString()
      });
      alert(`Salary of ৳${amount} paid to ${userName}`);
    } catch (error) {
      console.error("Error paying salary:", error);
    }
  };

  const filteredUsers = users.filter(u => 
    u.name?.toLowerCase().includes(searchQuery.toLowerCase()) || 
    u.email?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-gray-900">HR & Staff Management</h1>
      </div>

      <div className="flex gap-2 p-1 bg-white rounded-xl shadow-sm border border-gray-100 w-fit">
        <button 
          className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${activeTab === 'staff' ? 'bg-indigo-50 text-indigo-700' : 'text-gray-600 hover:bg-gray-50'}`}
          onClick={() => setActiveTab('staff')}
        >
          Staff Directory
        </button>
        <button 
          className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${activeTab === 'attendance' ? 'bg-indigo-50 text-indigo-700' : 'text-gray-600 hover:bg-gray-50'}`}
          onClick={() => setActiveTab('attendance')}
        >
          Daily Attendance
        </button>
        <button 
          className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${activeTab === 'salary' ? 'bg-indigo-50 text-indigo-700' : 'text-gray-600 hover:bg-gray-50'}`}
          onClick={() => setActiveTab('salary')}
        >
          Salary Payment
        </button>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="p-4 border-b border-gray-100">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
            <input 
              type="text"
              placeholder="Search staff by name or email..."
              className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 text-gray-500 text-sm uppercase tracking-wider">
                <th className="p-4 font-medium">Staff Details</th>
                {activeTab === 'staff' && (
                  <>
                    <th className="p-4 font-medium">Role</th>
                    <th className="p-4 font-medium">Status</th>
                    <th className="p-4 font-medium text-right">Actions</th>
                  </>
                )}
                {activeTab === 'attendance' && (
                  <th className="p-4 font-medium text-right">Mark Today's Attendance</th>
                )}
                {activeTab === 'salary' && (
                  <th className="p-4 font-medium text-right">Process Salary</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={4} className="p-8 text-center text-gray-500">Loading staff...</td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-8 text-center text-gray-500">No staff found.</td>
                </tr>
              ) : (
                filteredUsers.map((user) => (
                  <tr key={user.id} className="hover:bg-gray-50 transition-colors">
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-indigo-50 flex items-center justify-center text-indigo-600">
                          <UserCircle size={24} />
                        </div>
                        <div>
                          <p className="font-medium text-gray-900">{user.name}</p>
                          <p className="text-xs text-gray-500">{user.email}</p>
                        </div>
                      </div>
                    </td>
                    
                    {activeTab === 'staff' && (
                      <>
                        <td className="p-4">
                          <select 
                            className="p-1.5 bg-gray-50 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none capitalize"
                            value={user.role}
                            onChange={(e) => handleRoleUpdate(user.id, e.target.value)}
                            disabled={user.email === 'bongodemy.official@gmail.com'}
                          >
                            <option value="pending">Pending</option>
                            <option value="salesman">Salesman</option>
                            <option value="godown">Godown Staff</option>
                            <option value="manager">Manager</option>
                            <option value="admin">Admin</option>
                          </select>
                        </td>
                        <td className="p-4">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium capitalize ${user.status === 'active' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
                            {user.status === 'active' ? <CheckCircle size={14} /> : <XCircle size={14} />}
                            {user.status}
                          </span>
                        </td>
                        <td className="p-4 text-right">
                          <button 
                            onClick={() => handleStatusUpdate(user.id, user.status === 'active' ? 'inactive' : 'active')}
                            disabled={user.email === 'bongodemy.official@gmail.com'}
                            className={`px-3 py-1.5 text-sm font-medium rounded-lg transition-colors disabled:opacity-50 ${user.status === 'active' ? 'text-red-600 bg-red-50 hover:bg-red-100' : 'text-green-600 bg-green-50 hover:bg-green-100'}`}
                          >
                            {user.status === 'active' ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      </>
                    )}

                    {activeTab === 'attendance' && (
                      <td className="p-4 text-right">
                        <div className="flex justify-end gap-2">
                          <button onClick={() => markAttendance(user.id, user.name, 'present')} className="px-3 py-1.5 bg-green-50 text-green-700 hover:bg-green-100 rounded-lg text-sm font-medium">Present</button>
                          <button onClick={() => markAttendance(user.id, user.name, 'absent')} className="px-3 py-1.5 bg-red-50 text-red-700 hover:bg-red-100 rounded-lg text-sm font-medium">Absent</button>
                          <button onClick={() => markAttendance(user.id, user.name, 'leave')} className="px-3 py-1.5 bg-amber-50 text-amber-700 hover:bg-amber-100 rounded-lg text-sm font-medium">Leave</button>
                        </div>
                      </td>
                    )}

                    {activeTab === 'salary' && (
                      <td className="p-4 text-right">
                        <button onClick={() => paySalary(user.id, user.name)} className="px-4 py-2 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-lg text-sm font-medium flex items-center gap-2 ml-auto">
                          <DollarSign size={16} />
                          Pay Salary
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
