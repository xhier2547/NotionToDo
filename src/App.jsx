import React, { useState, useEffect } from 'react';
import {
  CheckCircle2,
  Circle,
  Plus,
  Trash2,
  Calendar,
  Bell,
  Layout,
  Search,
  Settings,
  ChevronRight,
  Clock,
  Menu,
  ChevronDown,
  Palette,
  Maximize2
} from 'lucide-react';
import { format, isToday, isTomorrow, isPast } from 'date-fns';
import { supabase } from './lib/supabase';

const App = () => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [todos, setTodos] = useState([]);
  const [curriculum, setCurriculum] = useState(() => {
    const saved = localStorage.getItem('notion-curriculum');
    return saved ? JSON.parse(saved) : [];
  });
  const [activeTab, setActiveTab] = useState('tasks');
  const [isSidebarOpen, setSidebarOpen] = useState(window.innerWidth > 768);
  const [inputValue, setInputValue] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isSmartImportOpen, setIsSmartImportOpen] = useState(false);
  const [smartImportText, setSmartImportText] = useState('');
  const [draggedTodoId, setDraggedTodoId] = useState(null);
  const [theme, setTheme] = useState(() => localStorage.getItem('notion-theme') || 'light');
  const [notificationsEnabled, setNotificationsEnabled] = useState(Notification.permission === 'granted');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('notion-theme', theme);
  }, [theme]);

  useEffect(() => {
    // Check initial session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      if (session?.user) fetchTodos(session.user.id);
      else setLoading(false);
    });

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (session?.user) fetchTodos(session.user.id);
      else {
        setTodos([]);
        setLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const fetchTodos = async (userId) => {
    const { data, error } = await supabase
      .from('todos')
      .select('*')
      .order('created_at', { ascending: true });
    
    if (error) console.error('Error fetching todos:', error);
    else setTodos(data || []);
    setLoading(false);
  };

  useEffect(() => {
    if (!user) return;

    // Real-time subscription
    const channel = supabase
      .channel('schema-db-changes')
      .on('postgres_changes', { 
        event: '*', 
        schema: 'public', 
        table: 'todos',
        filter: `user_id=eq.${user.id}`
      }, (payload) => {
        if (payload.eventType === 'INSERT') {
          setTodos(prev => [...prev.filter(t => t.id !== payload.new.id), payload.new]);
        } else if (payload.eventType === 'UPDATE') {
          setTodos(prev => prev.map(t => t.id === payload.new.id ? payload.new : t));
        } else if (payload.eventType === 'DELETE') {
          setTodos(prev => prev.filter(t => t.id !== payload.old.id));
        }
      })
      .subscribe();

    return () => supabase.removeChannel(channel);
  }, [user]);

  const upsertTodo = async (todo) => {
    if (!user) return;
    const { error } = await supabase
      .from('todos')
      .upsert({ ...todo, user_id: user.id });
    if (error) console.error('Error upserting todo:', error);
  };

  const deleteFromSupabase = async (id) => {
    if (!user) return;
    const { error } = await supabase
      .from('todos')
      .delete()
      .eq('id', id);
    if (error) console.error('Error deleting todo:', error);
  };

  const migrateLocalData = async () => {
    const saved = localStorage.getItem('notion-todos');
    if (saved && user) {
      const localTodos = JSON.parse(saved);
      if (localTodos.length > 0) {
        setLoading(true);
        for (const todo of localTodos) {
          // Ensure every todo has a proper UUID for Supabase
          const syncedTodo = { 
            ...todo, 
            id: typeof todo.id === 'string' && todo.id.length > 30 ? todo.id : crypto.randomUUID() 
          };
          await upsertTodo(syncedTodo);
        }
        await fetchTodos(user.id);
        localStorage.removeItem('notion-todos'); // Clean up after successful migration
        alert('Data synced to Cloud successfully!');
      }
    }
  };

  const addTodo = async (e) => {
    if (e.key === 'Enter' && inputValue.trim()) {
      const newTodo = {
        id: crypto.randomUUID(), // Use UUID for Supabase
        text: inputValue,
        completed: false,
        created_at: new Date().toISOString(),
        width: 'sm',
        subtasks: [],
        color: '#f8f9fa'
      };
      setTodos([newTodo, ...todos]);
      setInputValue('');
      upsertTodo(newTodo);
    }
  };

  useEffect(() => {
    const checkTasks = setInterval(() => {
      if (notificationsEnabled) {
        const now = new Date();
        todos.forEach(todo => {
          if (!todo.completed && !todo.reminded && todo.dueDate) {
            const dueDate = new Date(todo.dueDate);
            if (dueDate <= now) {
              new Notification("Task Reminder", {
                body: `Goal: ${todo.text}`,
                icon: "/pwa-192x192.png"
              });
              setTodos(prev => prev.map(t =>
                t.id === todo.id ? { ...t, reminded: true } : t
              ));
            }
          }
        });
      }
    }, 60000); // Check every minute

    return () => clearInterval(checkTasks);
  }, [todos, notificationsEnabled]);

  const toggleTodoRecursive = (todosList, id) => {
    return todosList.map(todo => {
      if (todo.id === id) {
        const newStatus = !todo.completed;
        const toggleSubtasks = (subs, status) =>
          subs?.map(sub => ({ ...sub, completed: status, subtasks: toggleSubtasks(sub.subtasks, status) }));
        return {
          ...todo,
          completed: newStatus,
          subtasks: toggleSubtasks(todo.subtasks, newStatus)
        };
      }
      if (todo.subtasks?.length > 0) {
        const updatedSubtasks = toggleTodoRecursive(todo.subtasks, id);
        const allDone = updatedSubtasks.every(st => st.completed);
        return { ...todo, subtasks: updatedSubtasks, completed: allDone };
      }
      return todo;
    });
  };

  const handleToggle = (id) => {
    const newTodos = toggleTodoRecursive(todos, id);
    setTodos(newTodos);

    // Find the top-level todo that was affected and upsert it
    const findAffectedTopLevelTodo = (items, targetId) => {
      for (const item of items) {
        if (item.id === targetId) return item;
        if (item.subtasks) {
          const foundInSubtasks = findAffectedTopLevelTodo(item.subtasks, targetId);
          if (foundInSubtasks) return item; // Return the parent if subtask found
        }
      }
      return null;
    };
    const affectedTodo = findAffectedTopLevelTodo(newTodos, id);
    if (affectedTodo) upsertTodo(affectedTodo);
  };

  const updateCardColor = (id, color) => {
    const updated = todos.map(todo => todo.id === id ? { ...todo, color } : todo);
    setTodos(updated);
    const target = updated.find(t => t.id === id);
    if (target) upsertTodo(target);
  };

  const updateCardWidth = (id) => {
    const updated = todos.map(todo => {
      if (todo.id === id) {
        const widths = ['sm', 'md', 'lg'];
        const currentIndex = widths.indexOf(todo.width || 'sm');
        const nextIndex = (currentIndex + 1) % widths.length;
        return { ...todo, width: widths[nextIndex] };
      }
      return todo;
    });
    setTodos(updated);
    const target = updated.find(t => t.id === id);
    if (target) upsertTodo(target);
  };

  const calculateProgress = (todo) => {
    if (!todo.subtasks || todo.subtasks.length === 0) return todo.completed ? 100 : 0;

    const flattenSubtasks = (items) => {
      let tasks = [];
      items.forEach(item => {
        tasks.push(item);
        if (item.subtasks) tasks = tasks.concat(flattenSubtasks(item.subtasks));
      });
      return tasks;
    };

    const allTasks = flattenSubtasks(todo.subtasks);
    const completed = allTasks.filter(t => t.completed).length;
    return Math.round((completed / allTasks.length) * 100);
  };

  const deleteTodo = (id) => {
    const removeRecursive = (list) => {
      return list
        .filter(t => t.id !== id)
        .map(t => ({ ...t, subtasks: t.subtasks ? removeRecursive(t.subtasks) : [] }));
    };
    setTodos(removeRecursive(todos));
    deleteFromSupabase(id); // Sync deletion with Supabase
  };

  const updateTodoTextRecursive = (list, id, newText) => {
    return list.map(t => {
      if (t.id === id) return { ...t, text: newText };
      if (t.subtasks) return { ...t, subtasks: updateTodoTextRecursive(t.subtasks, id, newText) };
      return t;
    });
  };

  const handleTextUpdate = (id, newText) => {
    const newTodos = updateTodoTextRecursive(todos, id, newText);
    setTodos(newTodos);

    const findAffectedTopLevelTodo = (items, targetId) => {
      for (const item of items) {
        if (item.id === targetId) return item;
        if (item.subtasks) {
          const foundInSubtasks = findAffectedTopLevelTodo(item.subtasks, targetId);
          if (foundInSubtasks) return item;
        }
      }
      return null;
    };
    const affectedTodo = findAffectedTopLevelTodo(newTodos, id);
    if (affectedTodo) upsertTodo(affectedTodo);
  };

  const handleDragStart = (id) => setDraggedTodoId(id);
  const handleDragOver = (e) => e.preventDefault();
  const handleDrop = (targetId) => {
    if (draggedTodoId && draggedTodoId !== targetId) {
      const draggedIndex = todos.findIndex(t => t.id === draggedTodoId);
      const targetIndex = todos.findIndex(t => t.id === targetId);
      const newTodos = [...todos];
      const [draggedItem] = newTodos.splice(draggedIndex, 1);
      newTodos.splice(targetIndex, 0, draggedItem);
      setTodos(newTodos);
      // Upsert all todos to reflect the new order (or at least the reordered ones)
      newTodos.forEach(t => upsertTodo(t));
    }
    setDraggedTodoId(null);
  };

  const addSubtaskRecursive = (list, parentId) => {
    return list.map(t => {
      if (t.id === parentId) {
        const newSub = { id: crypto.randomUUID(), text: 'New subtask', completed: false, subtasks: [], created_at: new Date().toISOString() };
        return { ...t, subtasks: [...(t.subtasks || []), newSub] };
      }
      if (t.subtasks) return { ...t, subtasks: addSubtaskRecursive(t.subtasks, parentId) };
      return t;
    });
  };

  const handleAddSubtask = (parentId) => {
    const newTodos = addSubtaskRecursive(todos, parentId);
    setTodos(newTodos);
    
    // Find the affected top-level project and sync
    const findAffected = (items, targetId) => {
      for (const item of items) {
        if (item.id === targetId) return item;
        if (item.subtasks) {
          if (findAffected(item.subtasks, targetId)) return item;
        }
      }
      return null;
    };
    const affected = findAffected(newTodos, parentId);
    if (affected) upsertTodo(affected);
  };

  const requestNotificationPermission = async () => {
    const permission = await Notification.requestPermission();
    setNotificationsEnabled(permission === 'granted');
    if (permission === 'granted') {
      new Notification("Welcome!", { body: "Notifications are now enabled for your Todo list." });
    }
  };

  const toggleSidebar = () => setSidebarOpen(!isSidebarOpen);

  if (loading) return (
    <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-primary)' }}>
      <div className="spinner"></div>
    </div>
  );

  if (!user) return <Auth />;

  return (
    <div className="app-container">
      {/* Sidebar Overlay for Mobile */}
      {isSidebarOpen && window.innerWidth <= 768 && (
        <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Sidebar */}
      <aside className={`sidebar glass ${isSidebarOpen ? 'open' : ''}`}>
        <div className="brand" style={{ padding: '0 8px', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div style={{ background: 'var(--accent-color)', width: '24px', height: '24px', borderRadius: '4px' }}></div>
          <span style={{ fontWeight: '600' }}>Notion Todo</span>
        </div>

        <nav>
          <div style={{ padding: '0 12px 12px', fontSize: '11px', color: 'var(--text-secondary)' }}>
            Logged in as:<br/>
            <span style={{ fontWeight: '600', color: 'var(--text-primary)' }}>{user?.email}</span>
          </div>
          <button onClick={() => { setIsSearchOpen(true); if (window.innerWidth <= 768) setSidebarOpen(false); }} className="nav-item"><Search size={18} /> Quick Find</button>
          <button className="nav-item"><Clock size={18} /> Updates</button>
          <button onClick={() => { setIsSettingsOpen(true); if (window.innerWidth <= 768) setSidebarOpen(false); }} className="nav-item"><Settings size={18} /> Settings</button>

          <div style={{ margin: '20px 0 8px 12px', fontSize: '12px', fontWeight: '600', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
            Private
          </div>
          <button onClick={() => { setActiveTab('tasks'); if (window.innerWidth <= 768) setSidebarOpen(false); }} className={`nav-item ${activeTab === 'tasks' ? 'active' : ''}`} style={{ width: '100%', textAlign: 'left' }}>
            <CheckCircle2 size={18} /> My Tasks
          </button>
          <button onClick={() => { setActiveTab('curriculum'); if (window.innerWidth <= 768) setSidebarOpen(false); }} className={`nav-item ${activeTab === 'curriculum' ? 'active' : ''}`} style={{ width: '100%', textAlign: 'left' }}>
            <Layout size={18} /> AI Curriculum
          </button>
        </nav>

        <div style={{ marginTop: 'auto' }}>
          <button
            className="nav-item"
            style={{ width: '100%' }}
            onClick={requestNotificationPermission}
          >
            <Bell size={18} color={notificationsEnabled ? 'var(--success-color)' : 'var(--text-secondary)'} />
            {notificationsEnabled ? 'Notifications On' : 'Enable Notifications'}
          </button>
          <button 
            className="nav-item" 
            style={{ width: '100%', color: 'var(--accent-color)', fontWeight: '600' }}
            onClick={migrateLocalData}
          >
            <Clock size={18} /> Sync Local Data 🚀
          </button>
          <button 
            className="nav-item" 
            style={{ width: '100%' }}
            onClick={() => supabase.auth.signOut()}
          >
            <Clock size={18} /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="main-content">
        {activeTab === 'tasks' ? (
          <>
            <div className="mobile-nav">
              <button onClick={() => setSidebarOpen(true)}>
                <Menu size={20} />
              </button>
              <div style={{ fontWeight: '600', fontSize: '14px' }}>Notion Todo</div>
              <div style={{ width: '20px' }}></div>
            </div>

            <header className="todo-container header-compact">
              <div className="header-content">
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                  <h1 style={{ fontSize: '28px', fontWeight: '700' }}>Daily Goals</h1>
                </div>
                <div className="header-meta">
                  <p style={{ color: 'var(--text-secondary)', fontSize: '14px' }}>Organize your day and stay on track with Notion tasks.</p>
                </div>
              </div>
            </header>

            <section className="todo-container content-area">
              <div className="add-task-outer">
                <div className="add-task-minimal">
                  <Plus size={18} color="var(--text-secondary)" />
                  <input
                    type="text"
                    placeholder="New objective..."
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    onKeyDown={addTodo}
                  />
                  <button
                    onClick={() => setIsSmartImportOpen(true)}
                    className="smart-add-pill"
                  >
                    Smart Add
                  </button>
                </div>
              </div>

              <div className="workspace-sections">
                <div className="col-left">
                  {/* Daily Goals Section */}
                  <div className="section-header-minimal">
                    <h2 style={{ fontSize: '11px' }}>Daily Goals</h2>
                  </div>

                  <div className="daily-list-minimal">
                    {todos.filter(t => !t.subtasks || t.subtasks.length === 0).length === 0 ? (
                      <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '13px' }}>
                        No daily goals.
                      </div>
                    ) : (
                      todos.filter(t => !t.subtasks || t.subtasks.length === 0).map(todo => (
                        <TodoItem
                          key={todo.id}
                          todo={todo}
                          onToggle={handleToggle}
                          onDelete={deleteTodo}
                          onTextUpdate={handleTextUpdate}
                          onAddSubtask={handleAddSubtask}
                        />
                      ))
                    )}
                  </div>
                </div>

                <div className="col-right">
                  {/* Projects Section */}
                  <div className="section-header-minimal">
                    <h2 style={{ fontSize: '11px' }}>Active Projects</h2>
                  </div>

                  <div className="workspace-grid">
                    {todos.filter(t => t.subtasks && t.subtasks.length > 0).length === 0 ? (
                      <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-secondary)', border: '1px dashed var(--border-color)', borderRadius: 'var(--radius-md)', gridColumn: '1 / -1' }}>
                        No active projects.
                      </div>
                    ) : (
                      todos.filter(t => t.subtasks && t.subtasks.length > 0).map(todo => (
                        <ProjectCard
                          key={todo.id}
                          todo={todo}
                          onToggle={handleToggle}
                          onDelete={deleteTodo}
                          onColorChange={updateCardColor}
                          onWidthChange={updateCardWidth}
                          onTextUpdate={handleTextUpdate}
                          onAddSubtask={handleAddSubtask}
                          progress={calculateProgress(todo)}
                          onDragStart={() => handleDragStart(todo.id)}
                          onDragOver={handleDragOver}
                          onDrop={() => handleDrop(todo.id)}
                        />
                      ))
                    )}
                  </div>
                </div>
              </div>
            </section>
          </>
        ) : (
          <CurriculumView curriculum={curriculum} setCurriculum={setCurriculum} addTodo={(text) => {
            const newTodo = {
              id: crypto.randomUUID(),
              text,
              completed: false,
              created_at: new Date().toISOString(),
              width: 'sm',
              subtasks: [],
              color: '#f8f9fa'
            };
            setTodos([newTodo, ...todos]);
            setActiveTab('tasks');
            upsertTodo(newTodo);
          }} />
        )}
      </main>

      {/* Search Overlay */}
      {isSearchOpen && (
        <div className="overlay" onClick={() => setIsSearchOpen(false)}>
          <div className="modal glass" onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '16px', borderBottom: '1px solid var(--border-color)' }}>
              <Search size={20} color="var(--text-secondary)" />
              <input
                autoFocus
                type="text"
                placeholder="Search tasks or curriculum..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                style={{ background: 'transparent', border: 'none', width: '100%', fontSize: '18px', color: 'var(--text-primary)' }}
              />
            </div>
            <div style={{ maxHeight: '400px', overflowY: 'auto', padding: '8px' }}>
              {searchQuery && (
                <>
                  {todos.filter(t => t.text.toLowerCase().includes(searchQuery.toLowerCase())).map(t => (
                    <div key={t.id} className="nav-item" onClick={() => { setActiveTab('tasks'); setIsSearchOpen(false); }}>
                      <CheckCircle2 size={16} /> {t.text}
                    </div>
                  ))}
                  {curriculum.filter(c => c.project.toLowerCase().includes(searchQuery.toLowerCase()) || c.goal.toLowerCase().includes(searchQuery.toLowerCase())).map((c, i) => (
                    <div key={i} className="nav-item" onClick={() => { setActiveTab('curriculum'); setIsSearchOpen(false); }}>
                      <Layout size={16} /> {c.project}
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Settings Overlay */}
      {isSettingsOpen && (
        <div className="overlay" onClick={() => setIsSettingsOpen(false)}>
          <div className="modal glass" style={{ maxWidth: '400px' }} onClick={e => e.stopPropagation()}>
            <div style={{ padding: '24px' }}>
              <h2 style={{ marginBottom: '24px' }}>Settings</h2>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <span>Theme</span>
                <button
                  onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
                  className="tag"
                  style={{ background: 'var(--accent-color)', color: 'white' }}
                >
                  {theme === 'light' ? 'Switch to Dark' : 'Switch to Light'}
                </button>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
                <span>Notifications</span>
                <span className="tag">{notificationsEnabled ? 'Enabled' : 'Disabled'}</span>
              </div>

              <button
                onClick={() => {
                  if (confirm('Clear all data?')) {
                    localStorage.clear();
                    window.location.reload();
                  }
                }}
                className="add-task-btn"
                style={{ color: 'var(--danger-color)', border: '1px solid var(--danger-color)' }}
              >
                <Trash2 size={16} /> Clear All Data
              </button>
            </div>
          </div>
        </div>
      )}

      <style dangerouslySetInnerHTML={{
        __html: `
        .mobile-only { display: none; }
        @media (max-width: 768px) {
          .mobile-only { display: block; }
        }
        .checkbox-btn { padding: 0; }
        .todo-item:hover .delete-btn { opacity: 1 !important; }
        .delete-btn:hover { color: var(--danger-color); }
        .date-picker {
          background: transparent;
          border: none;
          font-size: 11px;
          color: var(--text-secondary);
          padding: 2px 4px;
          border-radius: 4px;
        }
        .date-picker:hover {
          background: rgba(55, 53, 47, 0.04);
        }
        .overlay {
          position: fixed;
          top: 0; left: 0; right: 0; bottom: 0;
          background: rgba(0,0,0,0.4);
          display: flex;
          align-items: flex-start;
          justify-content: center;
          padding-top: 100px;
          z-index: 1000;
        }
        .modal {
          width: 90%;
          max-width: 600px;
          border-radius: var(--radius-md);
          box-shadow: var(--shadow-md);
          overflow: hidden;
        }
        button.nav-item {
          width: 100%;
          text-align: left;
        }
        .workspace-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
          gap: 24px;
          padding: 8px;
        }
        .card {
          border-radius: var(--radius-sm);
          overflow: hidden;
          display: flex;
          flex-direction: column;
          height: fit-content;
          border: 1px solid var(--border-color);
          transition: border-color 0.2s, grid-column 0.3s ease;
        }
        .card.sm { grid-column: span 1; }
        .card.md { grid-column: span 2; }
        .card.lg { grid-column: 1 / -1; }

        .card:hover {
          border-color: var(--accent-color);
        }
        .card-header {
          padding: 12px 16px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          background: rgba(55, 53, 47, 0.01);
        }
        .card-content {
          padding: 12px;
          max-height: 400px;
          overflow-y: auto;
        }
        .progress-container {
          height: 4px;
          background: rgba(55, 53, 47, 0.05);
          width: 100%;
        }
        .progress-bar {
          height: 100%;
          transition: width 0.3s ease;
        }
        .progress-pill {
          font-size: 11px;
          font-weight: 600;
          padding: 2px 8px;
          background: var(--bg-secondary);
          border-radius: 10px;
          color: var(--text-secondary);
        }
        .card-action {
          color: var(--text-secondary);
          opacity: 0.5;
        }
        .card-action:hover {
          opacity: 1;
        }
        .card-action.danger:hover {
          color: var(--danger-color);
        }
        .color-picker {
          display: grid;
          grid-template-columns: repeat(7, 1fr);
          gap: 8px;
          padding: 12px;
          background: var(--bg-primary);
          border-bottom: 1px solid var(--border-color);
        }
        .color-btn {
          width: 16px;
          height: 16px;
          border-radius: 50%;
          border: 1px solid var(--border-color);
        }
        .header-compact {
          padding-top: 40px !important;
          padding-bottom: 24px !important;
        }
        .header-content {
          display: flex;
          align-items: flex-end;
          gap: 24px;
        }
        .header-meta {
          padding-bottom: 6px;
        }
        .add-task-outer {
          max-width: 800px;
          margin: 0 auto 48px;
        }
        .add-task-minimal {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 8px 16px;
          border-bottom: 1px solid var(--border-color);
          transition: border-color 0.2s;
        }
        .add-task-minimal:focus-within {
          border-color: var(--accent-color);
        }
        .add-task-minimal input {
          background: transparent;
          border: none;
          flex: 1;
          font-size: 15px;
          color: var(--text-primary);
          outline: none;
        }
        .smart-add-pill {
          font-size: 12px;
          background: rgba(35, 131, 226, 0.1);
          color: var(--accent-color);
          padding: 4px 12px;
          border-radius: 12px;
          font-weight: 500;
          cursor: pointer;
        }
        .smart-add-pill:hover {
          background: rgba(35, 131, 226, 0.2);
        }
        .workspace-sections {
          display: grid;
          grid-template-columns: 320px 1fr;
          gap: 64px;
          align-items: flex-start;
          margin-top: 32px;
        }
        .section-header-minimal {
          margin-bottom: 20px;
          opacity: 0.6;
        }
        .section-header-minimal h2 {
          text-transform: uppercase;
          letter-spacing: 0.12em;
          font-weight: 700;
          margin: 0;
          color: var(--text-secondary);
        }
        .daily-list-minimal {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        @media (max-width: 1024px) {
          .workspace-sections {
            grid-template-columns: 1fr;
            gap: 40px;
          }
        }
        @media (max-width: 768px) {
          .sidebar {
            position: fixed;
            left: -240px;
            z-index: 2000;
          }
          .sidebar.open {
            left: 0;
          }
          .main-content {
            margin-left: 0 !important;
            padding-top: 60px;
          }
          .sidebar-overlay {
            position: fixed;
            top: 0; left: 0; right: 0; bottom: 0;
            background: rgba(0,0,0,0.3);
            z-index: 1500;
          }
          .mobile-nav {
            display: flex;
            position: fixed;
            top: 0; left: 0; right: 0;
            height: 50px;
            background: var(--bg-primary);
            border-bottom: 1px solid var(--border-color);
            align-items: center;
            justify-content: space-between;
            padding: 0 16px;
            z-index: 1000;
            backdrop-filter: blur(8px);
          }
          header.header-compact {
            padding-top: 20px !important;
          }
          .add-task-outer {
            margin-bottom: 32px;
          }
        }
        .spinner {
          width: 40px;
          height: 40px;
          border: 3px solid rgba(255,255,255,0.1);
          border-top-color: var(--accent-color);
          border-radius: 50%;
          animation: spin 1s linear infinite;
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
        .input-base:focus {
          outline: none;
          box-shadow: 0 0 0 2px var(--accent-color-transparent);
          background: rgba(0,0,0,0.08) !important;
        }
        .button-primary {
          background: var(--accent-color);
          color: white;
          border: none;
          border-radius: 8px;
          font-weight: 600;
          cursor: pointer;
          transition: opacity 0.2s;
        }
        .button-primary:hover {
          opacity: 0.9;
        }
        .todo-item {
          transition: background 0.2s;
          border-radius: 4px;
        }
        .todo-item:hover {
          background: rgba(55, 53, 47, 0.03);
        }
        .content-area {
          max-width: 1200px !important;
        }
        .todo-item:hover .todo-actions {
          opacity: 1 !important;
        }
      `}} />

      {/* Smart Import Overlay */}
      {isSmartImportOpen && (
        <div className="overlay" onClick={() => setIsSmartImportOpen(false)}>
          <div className="modal glass" onClick={e => e.stopPropagation()}>
            <div style={{ padding: '24px' }}>
              <h2 style={{ marginBottom: '16px' }}>Smart Add Multi-level Tasks</h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '14px', marginBottom: '16px' }}>
                Paste your structured text. Headers (Week/Day) will become parent tasks, and indented lines will become subtasks.
              </p>
              <textarea
                autoFocus
                value={smartImportText}
                onChange={e => setSmartImportText(e.target.value)}
                placeholder="Example:&#10;Week 1: RAG Setup&#10;  Infrastructure Setup&#10;  Data Load"
                style={{ width: '100%', height: '200px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', padding: '12px', color: 'var(--text-primary)', marginBottom: '16px' }}
              />
              <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                <button onClick={() => setIsSmartImportOpen(false)} className="tag" style={{ cursor: 'pointer' }}>Cancel</button>
                <button
                  onClick={() => {
                    // Advanced Parser Logic
                    const lines = smartImportText.split('\n').filter(l => l.trim());
                    const rootTodos = [];
                    let currentWeek = null;
                    let currentDay = null;

                    lines.forEach(line => {
                      const text = line.trim();
                      const isWeek = /^(สัปดาห์ที่|week)/i.test(text);
                      const isDay = /^(วันที่|day)/i.test(text);

                      if (isWeek) {
                        currentWeek = {
                          id: crypto.randomUUID(),
                          text,
                          completed: false,
                          subtasks: [],
                          created_at: new Date().toISOString()
                        };
                        rootTodos.push(currentWeek);
                        currentDay = null; // Reset day when new week starts
                      } else if (isDay) {
                        const dayNode = {
                          id: crypto.randomUUID(),
                          text,
                          completed: false,
                          subtasks: [],
                          created_at: new Date().toISOString()
                        };
                        if (currentWeek) {
                          currentWeek.subtasks.push(dayNode);
                        } else {
                          rootTodos.push(dayNode);
                        }
                        currentDay = dayNode;
                      } else {
                        const taskNode = {
                          id: crypto.randomUUID(),
                          text,
                          completed: false,
                          subtasks: [],
                          created_at: new Date().toISOString()
                        };
                        if (currentDay) {
                          currentDay.subtasks.push(taskNode);
                        } else if (currentWeek) {
                          currentWeek.subtasks.push(taskNode);
                        } else {
                          rootTodos.push(taskNode);
                        }
                      }
                    });

                    const newTodos = [...rootTodos, ...todos];
                    setTodos(newTodos);
                    setIsSmartImportOpen(false);
                    setSmartImportText('');
                    // Sync all new root todos to Supabase
                    rootTodos.forEach(t => upsertTodo(t));
                  }}
                  className="tag"
                  style={{ background: 'var(--accent-color)', color: 'white', cursor: 'pointer' }}
                >
                  Analyze & Add
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const CurriculumView = ({ curriculum, setCurriculum, addTodo }) => {
  const [isImporting, setIsImporting] = useState(false);
  const [importText, setImportText] = useState('');

  const parseCurriculum = () => {
    // Robust CSV-like parser to handle quotes and commas inside fields
    const newItems = [];
    const pattern = /(".*?"|[^,\n\r]+)(?=[,\n\r]|$)/g;
    const lines = importText.split(/\r?\n/);

    lines.forEach(line => {
      const parts = [];
      let match;
      while ((match = pattern.exec(line)) !== null) {
        let val = match[0].trim();
        // Remove quotes if present
        if (val.startsWith('"') && val.endsWith('"')) {
          val = val.substring(1, val.length - 1);
        }
        parts.push(val);
      }

      if (parts.length >= 4) {
        newItems.push({
          weeks: parts[0],
          project: parts[1],
          tech: parts[2],
          goal: parts[3]
        });
      }
    });

    if (newItems.length > 0) {
      setCurriculum(newItems);
      setIsImporting(false);
    }
  };

  return (
    <div className="todo-container">
      <header className="header">
        <div style={{ fontSize: '32px' }}>📚</div>
        <h1>AI Learning Curriculum</h1>
        <p style={{ color: 'var(--text-secondary)' }}>Break down your 8-week journey into actionable steps.</p>
        <button onClick={() => setIsImporting(true)} className="add-task-btn" style={{ background: 'var(--accent-color)', color: 'white', marginTop: '12px' }}>
          <Plus size={18} /> Update Curriculum
        </button>
      </header>

      {isImporting && (
        <div className="glass" style={{ padding: '20px', borderRadius: 'var(--radius-md)', marginBottom: '24px' }}>
          <textarea
            placeholder="Paste your curriculum text here (Format: Weeks, Project, Tech, Goal)"
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            style={{ width: '100%', height: '150px', background: 'transparent', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', padding: '12px', color: 'var(--text-primary)', marginBottom: '12px' }}
          />
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={parseCurriculum} className="tag" style={{ background: 'var(--accent-color)', color: 'white', cursor: 'pointer' }}>Process</button>
            <button onClick={() => setIsImporting(false)} className="tag" style={{ cursor: 'pointer' }}>Cancel</button>
          </div>
        </div>
      )}

      <div className="curriculum-list">
        {curriculum.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-secondary)' }}>
            No curriculum items yet. Click "Update Curriculum" to add your 8-week plan.
          </div>
        ) : (
          curriculum.map((item, idx) => (
            <div key={idx} className="glass" style={{ padding: '20px', borderRadius: 'var(--radius-md)', marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                <span className="tag" style={{ background: 'var(--accent-color)', color: 'white' }}>Week {item.weeks}</span>
                <span className="tag">{item.tech}</span>
              </div>
              <h3 style={{ marginBottom: '8px' }}>{item.project}</h3>
              <p style={{ fontSize: '14px', color: 'var(--text-secondary)', marginBottom: '16px' }}>{item.goal}</p>
              <button
                onClick={() => addTodo(`Goal: ${item.project} - ${item.goal.substring(0, 30)}...`)}
                className="add-task-btn"
                style={{ fontSize: '14px', padding: '8px' }}
              >
                <Plus size={16} /> Add to Today's Tasks
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

const ProjectCard = ({ todo, onToggle, onDelete, onColorChange, onWidthChange, onTextUpdate, onAddSubtask, progress, onDragStart, onDragOver, onDrop }) => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const colors = [
    '#f8f9fa', '#fff5f5', '#fff0f6', '#f3f0ff', '#e7f5ff', '#e3faf3', '#fff9db',
    '#ced4da', '#ffc9c9', '#fcc2d7', '#e0d1ff', '#a5d8ff', '#96f2d7', '#ffec99',
    '#868e96', '#fa5252', '#f06595', '#7950f2', '#228be6', '#12b886', '#fab005'
  ];
  const [showColorPicker, setShowColorPicker] = useState(false);

  return (
    <div
      className={`card ${todo.width || 'sm'} glass`}
      style={{ borderTop: `4px solid ${todo.color || 'var(--accent-color)'}` }}
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <div className="card-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1 }}>
          <button
            onClick={() => setIsCollapsed(!isCollapsed)}
            className="tag"
            style={{ padding: '4px', background: 'transparent' }}
          >
            {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
          </button>
          <input
            type="checkbox"
            checked={todo.completed}
            onChange={() => onToggle(todo.id)}
            style={{ width: '16px', height: '16px', cursor: 'pointer' }}
          />
          <div
            contentEditable
            suppressContentEditableWarning
            className="inline-edit"
            style={{
              fontWeight: '700',
              fontSize: '14px',
              color: 'var(--text-primary)',
              textDecoration: todo.completed ? 'line-through' : 'none',
              opacity: todo.completed ? 0.6 : 1
            }}
            onBlur={(e) => onTextUpdate(todo.id, e.target.innerText)}
          >
            {todo.text}
          </div>
          <span className="pill" style={{ padding: '2px 8px', fontSize: '10px' }}>{progress}%</span>
        </div>

        <div className="card-actions" style={{ display: 'flex', gap: '4px' }}>
          <button
            className="tag"
            onClick={() => onWidthChange(todo.id)}
            style={{ padding: '4px', background: 'transparent' }}
            title="Resize card"
          >
            <Maximize2 size={14} color="var(--text-secondary)" />
          </button>
          <button
            className="tag"
            onClick={() => setShowColorPicker(!showColorPicker)}
            style={{ padding: '4px', background: 'transparent' }}
          >
            <Palette size={14} color="var(--text-secondary)" />
          </button>
          <button className="tag" onClick={() => onDelete(todo.id)} style={{ padding: '4px', background: 'transparent' }}>
            <Trash2 size={14} color="#eb5757" />
          </button>
        </div>
      </div>

      {showColorPicker && (
        <div className="color-picker">
          {colors.map(c => (
            <button key={c} onClick={() => { onColorChange(todo.id, c); setShowColorPicker(false); }} style={{ background: c }} className="color-btn" />
          ))}
        </div>
      )}

      <div className="progress-container">
        <div className="progress-bar" style={{ width: `${progress}%`, background: todo.color || 'var(--accent-color)' }} />
      </div>

      {!isCollapsed && (
        <div className="card-content">
          {todo.subtasks && todo.subtasks.map(sub => (
            <TodoItem key={sub.id} todo={sub} onToggle={onToggle} onDelete={onDelete} onTextUpdate={onTextUpdate} onAddSubtask={onAddSubtask} />
          ))}
          <button
            onClick={() => onAddSubtask(todo.id)}
            style={{ fontSize: '11px', color: 'var(--accent-color)', padding: '8px 24px', background: 'transparent', width: '100%', textAlign: 'left', cursor: 'pointer', opacity: 0.7 }}
          >
            + Add Step
          </button>
        </div>
      )}
    </div>
  );
};

const TodoItem = ({ todo, onToggle, onDelete, onTextUpdate, onAddSubtask, level = 0 }) => {
  return (
    <div className="todo-group" style={{ marginBottom: '2px' }}>
      <div className="todo-item" style={{ paddingLeft: (level * 16 + 8) + 'px', borderBottom: 'none' }}>
        <button onClick={() => onToggle(todo.id)} className="checkbox-btn">
          {todo.completed ? (
            <CheckCircle2 size={16} className="checkbox checked" color="white" />
          ) : (
            <Circle size={16} className="checkbox" />
          )}
        </button>
        <div
          contentEditable
          suppressContentEditableWarning
          onBlur={(e) => onTextUpdate(todo.id, e.target.innerText)}
          className={`todo-text ${todo.completed ? 'completed' : ''}`}
          style={{ fontSize: '14px', flex: 1 }}
        >
          {todo.text}
        </div>
        <div className="todo-actions" style={{ display: 'flex', gap: '8px', opacity: 0 }}>
          <button onClick={() => onAddSubtask(todo.id)} className="card-action" title="Add subtask"><Plus size={14} /></button>
          <button onClick={() => onDelete(todo.id)} className="card-action danger" title="Delete"><Trash2 size={14} /></button>
        </div>
      </div>
      {todo.subtasks && todo.subtasks.map(sub => (
        <TodoItem key={sub.id} todo={sub} onToggle={onToggle} onDelete={onDelete} onTextUpdate={onTextUpdate} onAddSubtask={onAddSubtask} level={level + 1} />
      ))}
    </div>
  );
};

const Auth = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLogin, setIsLogin] = useState(true);
  const [msg, setMsg] = useState('');

  const handleAuth = async (e) => {
    e.preventDefault();
    setMsg('');
    const { error } = isLogin 
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password });
    
    if (error) setMsg(error.message);
    else if (!isLogin) setMsg('Check your email for confirmation!');
  };

  return (
    <div style={{ 
      height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-primary)' 
    }}>
      <div className="glass" style={{ padding: '40px', borderRadius: '12px', width: '320px' }}>
        <div style={{ textAlign: 'center', marginBottom: '32px' }}>
          <div style={{ background: 'var(--accent-color)', width: '40px', height: '40px', borderRadius: '8px', margin: '0 auto 16px' }}></div>
          <h2 style={{ fontSize: '24px', fontWeight: '700' }}>{isLogin ? 'Welcome back' : 'Create account'}</h2>
        </div>
        <form onSubmit={handleAuth} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <input 
            type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required
            className="input-base" style={{ background: 'rgba(0,0,0,0.05)', padding: '12px', borderRadius: '8px' }}
          />
          <input 
            type="password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} required
            className="input-base" style={{ background: 'rgba(0,0,0,0.05)', padding: '12px', borderRadius: '8px' }}
          />
          <button type="submit" className="button-primary" style={{ padding: '12px' }}>
            {isLogin ? 'Login' : 'Sign Up'}
          </button>
        </form>
        {msg && <div style={{ marginTop: '16px', fontSize: '12px', color: 'var(--accent-color)', textAlign: 'center' }}>{msg}</div>}
        <button onClick={() => setIsLogin(!isLogin)} style={{ marginTop: '24px', width: '100%', fontSize: '13px', background: 'transparent', color: 'var(--text-secondary)' }}>
          {isLogin ? "Don't have an account? Sign Up" : "Already have an account? Login"}
        </button>
      </div>
    </div>
  );
};

export default App;
