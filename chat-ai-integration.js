// ========== FIREBASE CONFIGURATION & CHAT ==========
const firebaseConfig = {
  apiKey: "AIzaSyCc6yEEy0Wo9X7ZChj_1Hm5ilTVjNHuqzk",
  authDomain: "chatroom-f89d5.firebaseapp.com",
  databaseURL: "https://chatroom-f89d5-default-rtdb.firebaseio.com",
  projectId: "chatroom-f89d5",
  storageBucket: "chatroom-f89d5.firebasestorage.app",
  messagingSenderId: "65426286005",
  appId: "1:65426286005:web:112ec0d7d7d96d5137a5fc"
};

let firebaseInitialized = false;
let db = null;
let username = localStorage.getItem('kuppyAutoUser') || 'anon';

function initFirebase() {
  if (firebaseInitialized) return;
  
  try {
    const script1 = document.createElement('script');
    script1.src = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js';
    document.head.appendChild(script1);
    
    script1.onload = () => {
      const script2 = document.createElement('script');
      script2.src = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database-compat.js';
      document.head.appendChild(script2);
      
      script2.onload = () => {
        try {
          firebase.initializeApp(firebaseConfig);
          db = firebase.database().ref('chat');
          firebaseInitialized = true;
          initChatSystem();
        } catch(e) {
          console.warn('Firebase init error (may already be initialized):', e);
        }
      };
    };
  } catch(e) {
    console.warn('Could not load Firebase:', e);
  }
}

function initChatSystem() {
  const root = firebase.database();
  const presenceRef = root.ref('presence');
  const typingRef = root.ref('typing');
  const onlineDiv = document.getElementById('onlineDiv');
  const msgsEl = document.getElementById('msgs');
  const input = document.getElementById('msg');
  const chatPanel = document.getElementById('chatPanel');
  const dmList = document.getElementById('dmList');
  
  if (!onlineDiv || !msgsEl) return;
  
  // Load existing messages
  db.limitToLast(100).on('child_added', snap => {
    const m = snap.val();
    if (!m) return;
    const div = document.createElement('div');
    div.innerHTML = `<b>${m.name}:</b> ${m.text}`;
    msgsEl.appendChild(div);
    msgsEl.scrollTop = msgsEl.scrollHeight;
  });
  // Ensure DM list starts empty and load closed list
  if (dmList) dmList.innerHTML = '';
  closedDms = loadClosedDms();
  if (dmList) {
    let publicItem = document.getElementById('dmListItem');
    if (!publicItem) {
      publicItem = document.createElement('div');
      publicItem.id = 'dmListItem';
      publicItem.style.textAlign = 'center';
      publicItem.style.fontWeight = '600';
      publicItem.onclick = showPublicChat;
      publicItem.textContent = 'Public';
      const span = document.createElement('span');
      span.textContent = 'Chat';
      publicItem.appendChild(span);
      dmList.appendChild(publicItem);
    }
    // Restore previously-open DM (if any) unless the user explicitly closed it
    const persisted = loadOpenDm();
    if (persisted && !(closedDms && closedDms.has && closedDms.has(persisted))) {
      addDMUser(persisted);
      // open after a short timeout to ensure DOM is ready
      try { openDM(persisted); } catch (e) { setTimeout(() => openDM(persisted), 50); }
    } else {
      // default to public chat
      showPublicChat();
    }
  }
  
  // Track online users
  presenceRef.on('value', snap => {
    const now = Date.now();
    const data = snap.val() || {};
    const online = Object.keys(data).filter(n => now - (data[n] || 0) < 60000 && n !== username);
    onlineDiv.textContent = '🟢 Online: ' + (online.length ? online.join(', ') : 'Waiting...');
  });
  
  // Set online when panel opens
  let lastOpen = null;
  setInterval(() => {
    const isOpen = chatPanel.style.display === 'flex';
    if (isOpen === lastOpen) return;
    lastOpen = isOpen;
    if (isOpen) {
      presenceRef.child(username).set(Date.now()).catch(() => {});
    } else {
      presenceRef.child(username).remove().catch(() => {});
      typingRef.child(username).remove().catch(() => {});
    }
  }, 200);
  
  // Listen for incoming DMs — do NOT auto-open or add to UI. Only store messages.
  root.ref('dms/' + username).on('child_added', snap => {
    const m = snap.val();
    if (!m) return;
    const fromUser = m.from;

    if (!dmConversations[fromUser]) {
      dmConversations[fromUser] = [];
    }

    const msgHTML = '<b style="color: #ff9cf0">' + fromUser + ':</b> ' + m.text;
    dmConversations[fromUser].push(msgHTML);

    // If this DM is currently open, update the view
    if (dmTarget === fromUser) {
      const msgsEl = document.getElementById('msgs');
      const div = document.createElement('div');
      div.innerHTML = msgHTML;
      msgsEl.appendChild(div);
      msgsEl.scrollTop = msgsEl.scrollHeight;
      } else {
        // Not viewing: store message only. Do not auto-add UI if closed.
    }
  });
  
  // Listen for chat clear
  root.ref('chat_meta').on('value', snap => {
    const v = snap.val();
    if (!v || !v.by) return;
    msgsEl.innerHTML = '';
    const div = document.createElement('div');
    div.innerHTML = '<i style="color:#ffcc66">Chat cleared by ' + v.by + '</i>';
    msgsEl.appendChild(div);
    msgsEl.scrollTop = msgsEl.scrollHeight;
  });
  
  // Typing indicator
  if (input) {
    input.addEventListener('input', () => {
      if (input.value.trim().length > 0) {
        typingRef.child(username).set(Date.now()).catch(() => {});
      } else {
        typingRef.child(username).remove().catch(() => {});
      }
    });
    
    input.addEventListener('blur', () => {
      typingRef.child(username).remove().catch(() => {});
    });
  }
}

let dmTarget = null;
let dmConversations = {}; // Store DM conversations
let closedDms = new Set();

function loadClosedDms() {
  try {
    const key = 'kuppyClosedDms_' + username;
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const arr = JSON.parse(raw || '[]');
    return new Set(Array.isArray(arr) ? arr : []);
  } catch (e) {
    console.warn('Could not load closed DMs', e);
    return new Set();
  }
}

function saveClosedDms() {
  try {
    const key = 'kuppyClosedDms_' + username;
    localStorage.setItem(key, JSON.stringify(Array.from(closedDms)));
  } catch (e) {
    console.warn('Could not save closed DMs', e);
  }
}

function markDmOpened(user) {
  if (closedDms.has(user)) {
    closedDms.delete(user);
    saveClosedDms();
  }
}

// Persist the currently opened DM so it survives reloads
function saveOpenDm(user) {
  try {
    if (!user) return localStorage.removeItem('kuppyOpenDm_' + username);
    localStorage.setItem('kuppyOpenDm_' + username, user);
  } catch (e) {
    console.warn('Could not save open DM', e);
  }
}

function loadOpenDm() {
  try {
    return localStorage.getItem('kuppyOpenDm_' + username) || null;
  } catch (e) {
    return null;
  }
}

function clearOpenDm() {
  try {
    localStorage.removeItem('kuppyOpenDm_' + username);
  } catch (e) {}
}

async function pickTarget(query) {
  if (!firebaseInitialized || !db) return null;
  query = (query || '').toLowerCase().trim();
  if (!query) return null;
  
  try {
    const snap = await firebase.database().ref('presence').once('value');
    const users = Object.keys(snap.val() || {});
    if (!users.length) return null;
    
    // Exact match
    for (const u of users) if (u.toLowerCase() === query) return u;
    
    // Starts with
    const starts = users.filter(u => u.toLowerCase().startsWith(query));
    if (starts.length) return starts.sort((a, b) => a.length - b.length)[0];
    
    // Contains
    const contains = users.filter(u => u.toLowerCase().includes(query));
    if (contains.length) return contains.sort((a, b) => a.length - b.length)[0];
    
    return null;
  } catch (e) {
    console.warn('Error picking target:', e);
    return null;
  }
}

function sysLine(html) {
  const msgsEl = document.getElementById('msgs');
  if (!msgsEl) return;
  const div = document.createElement('div');
  div.innerHTML = html;
  msgsEl.appendChild(div);
  msgsEl.scrollTop = msgsEl.scrollHeight;
}

function addDMUser(user) {
  const dmList = document.getElementById('dmList');
  if (!dmList) return;
  // Don't add a DM to the UI if the user explicitly closed it
  if (closedDms && closedDms.has && closedDms.has(user)) return;
  // Ensure conversation storage exists
  if (!dmConversations[user]) dmConversations[user] = [];

  // If UI item already exists, nothing more to do
  if (document.getElementById('dm-' + user)) return;
  
  const item = document.createElement('div');
  item.className = 'dmListItem';
  item.id = 'dm-' + user;
  
  const nameSpan = document.createElement('div');
  nameSpan.className = 'dmListItemName';
  nameSpan.textContent = user.substring(0, 8);
  nameSpan.title = user;
  nameSpan.onclick = (e) => {
    e.stopPropagation();
    openDM(user);
  };
  // Badge for unread count
  const badge = document.createElement('span');
  badge.className = 'dmBadge';
  badge.id = 'dmBadge-' + user;
  badge.style.display = 'none';
  badge.title = 'Unread messages';
  
  const closeBtn = document.createElement('button');
  closeBtn.className = 'dmCloseBtn';
  closeBtn.textContent = '×';
  closeBtn.onclick = (e) => {
    e.stopPropagation();
    closeDM(user);
  };
  closeBtn.title = 'Close DM';
  
  item.appendChild(nameSpan);
  item.appendChild(closeBtn);
  // Make the entire item clickable (so clicks anywhere register)
  item.onclick = (e) => {
    // If close button was clicked, it will call stopPropagation and prevent this
    openDM(user);
  };
  
  dmList.appendChild(item);
  // DM added to UI
}

function closeDM(user) {
  // Delete conversation
  delete dmConversations[user];
  
  // Remove from UI
  const dmItem = document.getElementById('dm-' + user);
  if (dmItem) dmItem.remove();
  
  // If this was the open DM, return to public chat
  if (dmTarget === user) {
    showPublicChat();
  }
  // Persist closed state so it doesn't reopen on reload
  try {
    closedDms.add(user);
    saveClosedDms();
  } catch (e) {
    console.warn('Could not persist closed DM', e);
  }
  // Closed DM persisted
  // If this DM was the persisted open DM, clear that so it doesn't reopen
  try {
    const persisted = loadOpenDm();
    if (persisted === user) clearOpenDm();
  } catch (e) {}
}

function openDM(user) {
  dmTarget = user;
  const msgsEl = document.getElementById('msgs');
  const chatModeEl = document.getElementById('chatMode');
  const onlineDiv = document.getElementById('onlineDiv');
  const input = document.getElementById('msg');
  
  // Update UI
  onlineDiv.style.display = 'none';
  chatModeEl.style.display = 'block';
  chatModeEl.textContent = '💬 DM with ' + user;
  
  // Load DM history
  msgsEl.innerHTML = '';
  if (dmConversations[user]) {
    dmConversations[user].forEach(msg => {
      const div = document.createElement('div');
      div.innerHTML = msg;
      msgsEl.appendChild(div);
    });
  }
  
  // Update active status in list
  document.querySelectorAll('.dmListItem').forEach(item => {
    item.classList.remove('active');
  });
  const activeItem = document.getElementById('dm-' + user);
  if (activeItem) activeItem.classList.add('active');
  
  input.placeholder = 'Message ' + user + '...';
  msgsEl.scrollTop = msgsEl.scrollHeight;
  // Persist opened DM so it remains open after reloads
  try { saveOpenDm(user); } catch (e) {}
}

function showPublicChat() {
  dmTarget = null;
  const msgsEl = document.getElementById('msgs');
  const chatModeEl = document.getElementById('chatMode');
  const onlineDiv = document.getElementById('onlineDiv');
  const input = document.getElementById('msg');
  
  // Update UI
  onlineDiv.style.display = 'block';
  chatModeEl.style.display = 'none';
  input.placeholder = 'Type message...';
  
  // Reload public messages
  msgsEl.innerHTML = '';
  if (firebaseInitialized && db) {
    db.limitToLast(50).once('value', snap => {
      snap.forEach(childSnap => {
        const m = childSnap.val();
        if (m) {
          const div = document.createElement('div');
          div.innerHTML = '<b>' + m.name + ':</b> ' + m.text;
          msgsEl.appendChild(div);
        }
      });
      msgsEl.scrollTop = msgsEl.scrollHeight;
    });
  }
  
  // Update active status
  document.querySelectorAll('.dmListItem').forEach(item => {
    item.classList.remove('active');
  });
  document.getElementById('dmListItem').classList.add('active');
}

function send(e) {
  if (e && e.key === 'Enter') {
    const input = document.getElementById('msg');
    const t = input.value.trim();
    if (!t) return;
    
    // Handle commands
    if (t.toLowerCase() === '/clear') {
      input.value = '';
      if (!firebaseInitialized || !db) {
        sysLine('<i style="color:#ff6b6b">Chat not initialized</i>');
        return;
      }
      
      try {
        firebase.database().ref('chat').remove();
        firebase.database().ref('chat_meta').set({ by: username, time: Date.now() });
        document.getElementById('msgs').innerHTML = '';
        sysLine('<i style="color:#ffcc66">Chat cleared by ' + username + '</i>');
      } catch (err) {
        sysLine('<i style="color:#ff6b6b">Could not clear chat</i>');
      }
      return;
    }
    
    if (t.toLowerCase().startsWith('/dm ')) {
      input.value = '';
      const q = t.slice(4);
      pickTarget(q).then(target => {
        if (target) {
          // If user had previously closed this DM, reopen it now
          markDmOpened(target);
          addDMUser(target);
          openDM(target);
        } else {
          sysLine('<i style="color:#ff6b6b">No matching online user for: ' + q + '</i>');
        }
      });
      return;
    }

    if (t.toLowerCase().startsWith('/kick ')) {
      input.value = '';
      const arg = t.slice(6).trim();
      if (!arg) {
        sysLine('<i style="color:#ff6b6b">Usage: /kick &lt;user&gt;</i>');
        return;
      }

      // Simple client-side authorization check: only run if user is trusted
      const isTrusted = localStorage.getItem('kuppyTrusted') === 'true';
      if (!isTrusted) {
        sysLine('<i style="color:#ff6b6b">You are not authorized to kick users</i>');
        return;
      }

      // Resolve the target from presence and remove them
      pickTarget(arg).then(target => {
        if (!target) {
          sysLine('<i style="color:#ff6b6b">No matching online user for: ' + arg + '</i>');
          return;
        }

        try {
          const root = firebase.database();
          // Remove presence entry
          root.ref('presence').child(target).remove().catch(() => {});
          // Also clear any dangling dms for that user (best-effort)
          root.ref('dms').child(target).remove().catch(() => {});
          // Helper to ensure removal
          if (typeof removeStuckUser === 'function') removeStuckUser(target);

          sysLine('<i style="color:#ffcc66">' + target + ' was kicked by ' + username + '</i>');
        } catch (err) {
          console.warn('Kick error:', err);
          sysLine('<i style="color:#ff6b6b">Could not kick user: ' + target + '</i>');
        }
      });

      return;
    }
    
    // Send message
    if (!firebaseInitialized || !db) {
      sysLine('<i style="color:#ff6b6b">Chat not initialized</i>');
      return;
    }
    
    try {
      if (dmTarget) {
        // Send DM
        const msgsEl = document.getElementById('msgs');
        const msgHTML = '<b style="color: #00e5ff">You:</b> ' + t;
        dmConversations[dmTarget].push(msgHTML);
        const div = document.createElement('div');
        div.innerHTML = msgHTML;
        msgsEl.appendChild(div);
        msgsEl.scrollTop = msgsEl.scrollHeight;
        
        firebase.database().ref('dms/' + dmTarget).push({ 
          from: username, 
          text: t, 
          time: Date.now() 
        }).catch(() => {
          console.warn('Could not send DM');
        });
        // Sent a DM while viewing — no unread handling
      } else {
        // Send public message
        db.push({ name: username, text: t, time: Date.now() }).catch(() => {
          console.warn('Could not send message');
        });
      }
    } catch(err) {
      console.warn('Send error:', err);
    }
    input.value = '';
  }
}

function toggleChat() {
  const panel = document.getElementById('chatPanel');
  const toggle = document.getElementById('chatToggle');
  if (!panel || !toggle) return;
  
  const isOpen = panel.style.display === 'flex';
  
  if (!firebaseInitialized) {
    initFirebase();
  }
  
  panel.style.display = isOpen ? 'none' : 'flex';
  toggle.style.transform = isOpen ? 'scale(1)' : 'scale(1.15)';

  // If we're opening the panel, restore persisted open DM if present
  if (!isOpen) {
    const persisted = loadOpenDm();
    if (persisted && !(closedDms && closedDms.has && closedDms.has(persisted))) {
      addDMUser(persisted);
      try { openDM(persisted); } catch (e) { setTimeout(() => openDM(persisted), 50); }
    } else {
      try { showPublicChat(); } catch (e) {}
    }
  }
  
  if (!isOpen && !panel.dataset.draggable) {
    makePanelDraggable(panel);
    panel.dataset.draggable = 'true';
  }
}

// ========== AI ASSISTANT ==========
const AI_URL = "https://been-feel-automotive-direct.trycloudflare.com/ask";

async function askAI(e) {
  if (e.key !== 'Enter') return;

  const input = document.getElementById('aiInput');
  const output = document.getElementById('aiOutput');

  if (!input || !output) return;

  const message = input.value.trim();
  if (!message) return;

  const userDiv = document.createElement('div');
  userDiv.innerHTML = '<b>You:</b> ' + message;
  output.appendChild(userDiv);

  input.value = '';
  output.scrollTop = output.scrollHeight;

  const aiDiv = document.createElement('div');
  aiDiv.innerHTML = '<b>AI:</b> Thinking...';
  output.appendChild(aiDiv);
  output.scrollTop = output.scrollHeight;

  try {
    const res = await fetch('https://been-feel-automotive-direct.trycloudflare.com/ask', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({ prompt: message }),
      mode: 'cors',
      credentials: 'omit'
    });

    if (!res.ok) {
      throw new Error(`HTTP error! status: ${res.status}`);
    }

    const data = await res.json();
    aiDiv.innerHTML = '<b>AI:</b> ' + (data.reply || 'No response');

  } catch (err) {
    console.error('AI Error:', err);
    aiDiv.innerHTML = '<b>AI:</b> Server offline - check connection';
  }

  output.scrollTop = output.scrollHeight;
}

function toggleAI() {
  const panel = document.getElementById('aiPanel');
  if (!panel) return;
  panel.style.display =
    panel.style.display === 'flex' ? 'none' : 'flex';
}

// Initialize Firebase when page loads
window.addEventListener('load', () => {
  setTimeout(initFirebase, 1000);
});

function makePanelDraggable(panel) {
  const header = panel.querySelector('.panel-header');
  if (!header) return;
  
  let isDragging = false;
  let startX, startY, initialLeft, initialTop;
  
  header.onmousedown = (e) => {
    isDragging = true;
    startX = e.clientX;
    startY = e.clientY;
    
    const rect = panel.getBoundingClientRect();
    initialLeft = rect.left;
    initialTop = rect.top;
    
    panel.style.zIndex = '951';
    header.style.cursor = 'grabbing';
    
    e.preventDefault();
  };
  
  const handleMouseMove = (e) => {
    if (!isDragging) return;
    
    const deltaX = e.clientX - startX;
    const deltaY = e.clientY - startY;
    
    const newLeft = initialLeft + deltaX;
    const newTop = initialTop + deltaY;
    
    const maxLeft = window.innerWidth - panel.offsetWidth;
    const maxTop = window.innerHeight - panel.offsetHeight;
    
    panel.style.left = Math.max(0, Math.min(newLeft, maxLeft)) + 'px';
    panel.style.top = Math.max(0, Math.min(newTop, maxTop)) + 'px';
    panel.style.bottom = 'auto';
    panel.style.right = 'auto';
  };
  
  const handleMouseUp = () => {
    if (!isDragging) return;
    
    isDragging = false;
    header.style.cursor = 'move';
    panel.style.zIndex = '950';
  };
  
  document.addEventListener('mousemove', handleMouseMove);
  document.addEventListener('mouseup', handleMouseUp);
}

// Prevent missing function crash
function checkAchievements() {}

// Function to remove a stuck user from presence
function removeStuckUser(userName) {
  if (!firebaseInitialized) {
    console.warn('Firebase not initialized');
    return;
  }
  
  try {
    firebase.database().ref('presence').child(userName).remove();
    console.log('Removed ' + userName + ' from presence');
  } catch (e) {
    console.error('Error removing user:', e);
  }
}

