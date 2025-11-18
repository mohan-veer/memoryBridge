// Content script - Extracts messages from LLM chat pages

class LLMMessageExtractor {
  constructor() {
    this.platform = this.detectPlatform();
    console.log('The detected platform is:', this.platform)
  }

  detectPlatform() {
    const hostname = window.location.hostname;
    if (hostname.includes('deepseek')) return 'deepseek';
    if (hostname.includes('claude')) return 'claude';
    if (hostname.includes('openai') || hostname.includes('chatgpt')) return 'chatgpt';
    if (hostname.includes('gemini')) return 'gemini';
    return 'unknown';
  }

  extractMessages() {
    switch (this.platform) {
      case 'deepseek':
        return this.extractDeepSeekMessages();
      case 'claude':
        return this.extractClaudeMessages();
      case 'chatgpt':
        return this.extractChatGPTMessages();
      case 'gemini':
        return this.extractGeminiMessages();
      default:
        return [];
    }
  }

  extractDeepSeekMessages() {
    const messages = [];
    // DeepSeek uses div elements with specific classes for messages
    const chatContainer = document.querySelector('[class*="chat"]') || document.body;
    
    // Look for message pairs (user + assistant)
    const messageElements = chatContainer.querySelectorAll('[class*="message"], [class*="Message"]');
    
    messageElements.forEach((element, index) => {
      const text = element.innerText?.trim();
      if (!text) return;
      
      // Determine role based on class names or position
      const isUser = element.className.includes('user') || 
                     element.querySelector('[class*="user"]') ||
                     index % 2 === 0;
      
      messages.push({
        role: isUser ? 'user' : 'assistant',
        content: text,
        timestamp: Date.now() - (messageElements.length - index) * 1000,
        index: Math.floor(index / 2)
      });
    });

    return messages;
  }

  extractClaudeMessages() {
    const messages = [];
    
    // Claude uses specific data attributes and structure
    const messageElements = document.querySelectorAll('[data-testid*="message"], [class*="font-user-message"], [class*="font-claude-message"]');
    
    messageElements.forEach((element, index) => {
      const text = element.innerText?.trim();
      if (!text) return;
      
      const isUser = element.getAttribute('data-testid')?.includes('user') ||
                     element.className.includes('user');
      
      messages.push({
        role: isUser ? 'user' : 'assistant',
        content: text,
        timestamp: Date.now() - (messageElements.length - index) * 1000,
        index: Math.floor(index / 2)
      });
    });

    return messages;
  }

  extractChatGPTMessages() {
    const messages = [];
    
    // ChatGPT message structure
    const messageElements = document.querySelectorAll('[data-message-author-role], [class*="group"]');
    
    messageElements.forEach((element, index) => {
      const role = element.getAttribute('data-message-author-role');
      const text = element.innerText?.trim();
      
      if (!text || !role) return;
      
      messages.push({
        role: role === 'user' ? 'user' : 'assistant',
        content: text,
        timestamp: Date.now() - (messageElements.length - index) * 1000,
        index: Math.floor(index / 2)
      });
    });

    return messages;
  }

  extractGeminiMessages() {
    const messages = [];
    
    // Gemini uses specific message container structure
    const messageElements = document.querySelectorAll('[data-test-id*="message"], [class*="message-content"], .model-response-text, .user-query');
    
    // Alternative: look for message containers in the chat
    if (messageElements.length === 0) {
      const chatContainer = document.querySelector('[role="main"], .chat-history, [class*="conversation"]');
      if (chatContainer) {
        const allMessages = chatContainer.querySelectorAll('[class*="message"], [class*="query"], [class*="response"]');
        
        allMessages.forEach((element, index) => {
          const text = element.innerText?.trim();
          if (!text || text.length < 10) return;
          
          // Gemini alternates: user queries and model responses
          const isUser = element.className.includes('query') || 
                         element.className.includes('user') ||
                         index % 2 === 0;
          
          messages.push({
            role: isUser ? 'user' : 'assistant',
            content: text,
            timestamp: Date.now() - (allMessages.length - index) * 1000,
            index: Math.floor(index / 2)
          });
        });
      }
    } else {
      messageElements.forEach((element, index) => {
        const text = element.innerText?.trim();
        if (!text || text.length < 10) return;
        
        const isUser = element.className.includes('user') || 
                       element.className.includes('query');
        
        messages.push({
          role: isUser ? 'user' : 'assistant',
          content: text,
          timestamp: Date.now() - (messageElements.length - index) * 1000,
          index: Math.floor(index / 2)
        });
      });
    }

    return messages;
  }

  checkLoginStatus() {
    switch (this.platform) {
      case 'deepseek':
        // Check for user avatar or profile elements
        return !!document.querySelector('[class*="avatar"], [class*="profile"], [class*="user-menu"]');
      
      case 'claude':
        // Claude shows user menu when logged in
        return !!document.querySelector('[data-testid*="user"], [class*="user-menu"]');
      
      case 'chatgpt':
        // ChatGPT shows profile button when logged in
        return !!document.querySelector('button[id*="user"], [data-testid*="profile"]');
      
      case 'gemini':
        // Gemini shows profile/account button when logged in
        return !!document.querySelector('[aria-label*="Google Account"], [aria-label*="account"], button[aria-label*="profile"]');
      
      default:
        return false;
    }
  }
}

// Store conversation data intercepted from API
let interceptedConversationData = null;

// Expose to window for debugging
window.__memoryBridgeDebug = {
  getInterceptedData: () => interceptedConversationData,
  hasData: () => !!interceptedConversationData,
  clearData: () => { interceptedConversationData = null; },
  findData: null, // Will be set below
  debugResults: null
};

// Intercept fetch/XHR requests to capture conversation data
const originalFetch = window.fetch;
window.fetch = function(...args) {
  return originalFetch.apply(this, args).then(response => {
    // Clone response so we can read it without consuming it
    const clonedResponse = response.clone();
    
    // Check if this is a conversation API call
    const url = args[0]?.toString() || '';
    if (url.includes('conversation') || url.includes('chat') || url.includes('messages')) {
      console.log('🔍 MemoryBridge: Detected API call to:', url);
      
      clonedResponse.json().then(data => {
        console.log('📦 MemoryBridge: API response data:', data);
        
        // Store the conversation data
        if (data && (data.messages || data.mapping || data.conversation)) {
          interceptedConversationData = data;
          console.log('✅ MemoryBridge: Stored conversation data with', 
                      data.mapping ? Object.keys(data.mapping).length + ' nodes' : 
                      data.messages ? data.messages.length + ' messages' : 'data');
          console.log('💡 Type in console: __memoryBridgeDebug.getInterceptedData() to inspect');
        } else {
          console.log('⚠️ MemoryBridge: API response does not contain conversation data');
        }
      }).catch(err => {
        console.log('⚠️ MemoryBridge: Could not parse API response as JSON:', err);
      });
    }
    
    return response;
  });
};

console.log('🚀 MemoryBridge: API interception active');
console.log('💡 Debug commands:');
console.log('   __memoryBridgeDebug.hasData() - Check if data is captured');
console.log('   __memoryBridgeDebug.getInterceptedData() - View captured data');
console.log('   __memoryBridgeDebug.clearData() - Clear captured data');
console.log('   __memoryBridgeDebug.findData() - Find conversation data everywhere');

// Set up the findData function
window.__memoryBridgeDebug.findData = debugFindConversationData;

// Auto-run debug on ChatGPT
if (window.location.hostname.includes('chatgpt') || window.location.hostname.includes('openai')) {
  console.log('🤖 ChatGPT detected, running auto-debug in 3 seconds...');
  setTimeout(() => {
    debugFindConversationData();
  }, 3000);
}

// Message listener for communication with popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  const extractor = new LLMMessageExtractor();
  
  if (request.action === 'getMessages') {
    // Strategy 1: Try to extract from page's JavaScript state (React/Next.js data)
    const stateMessages = extractFromPageState(extractor.platform);
    if (stateMessages && stateMessages.length > 0) {
      console.log(`✅ Got ${stateMessages.length} messages from page state`);
      sendResponse({ success: true, messages: stateMessages, platform: extractor.platform });
      return true;
    }
    
    // Strategy 2: Try intercepted data
    if (interceptedConversationData) {
      console.log('Using intercepted conversation data');
      const msgs = extractMessagesFromAPIData(interceptedConversationData, extractor.platform);
      if (msgs && msgs.length > 0) {
        sendResponse({ success: true, messages: msgs, platform: extractor.platform });
        return true;
      }
    }
    
    // Strategy 3: DOM extraction with scroll
    console.log('No cached data available, falling back to DOM extraction with scroll');
    scrollToLoadAllMessages().then(() => {
      const msgs = extractor.extractMessages();
      sendResponse({ success: true, messages: msgs, platform: extractor.platform });
    }).catch(() => {
      const msgs = extractor.extractMessages();
      sendResponse({ success: true, messages: msgs, platform: extractor.platform });
    });
    
    return true; // Keep channel open for async response
  }
  
  if (request.action === 'checkLogin') {
    const isLoggedIn = extractor.checkLoginStatus();
    sendResponse({ success: true, isLoggedIn, platform: extractor.platform });
  }

  if (request.action === 'injectContext') {
    injectContextToChat(request.context);
    sendResponse({ success: true });
  }
  
  return true; // Keep channel open for async response
});

// Extract conversation data from page's JavaScript state
function extractFromPageState(platform) {
  console.log('🔍 Searching for conversation data in page state...');
  
  try {
    if (platform === 'chatgpt') {
      // Method 1: Check localStorage for CURRENT conversation data
      console.log('📦 Checking localStorage for conversation data...');
      try {
        // Get current conversation ID from URL
        const urlMatch = window.location.pathname.match(/\/c\/([a-f0-9-]+)/);
        const currentConvoId = urlMatch ? urlMatch[1] : null;
        console.log('📌 Current conversation ID from URL:', currentConvoId);
        
        // Search for current conversation data in localStorage
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          
          // Look for keys that might contain the conversation data
          if (key && currentConvoId && (
              key.includes(currentConvoId) || 
              key.includes('conversation/') ||
              key.includes('messages')
          )) {
            console.log('🔍 Checking localStorage key:', key);
            try {
              const data = JSON.parse(localStorage.getItem(key));
              
              // Check if this data has the mapping structure we need
              if (data && (data.mapping || (data.value && data.value.mapping))) {
                console.log('✅ Found conversation data with mapping in localStorage:', key);
                console.log('📦 Data:', data);
                
                const conversationData = data.value || data;
                const messages = extractMessagesFromAPIData(conversationData, platform);
                if (messages.length > 0) {
                  console.log(`✅ Extracted ${messages.length} messages from localStorage`);
                  return messages;
                }
              }
            } catch (e) {
              // Not JSON or parse error, skip
            }
          }
        }
        
        console.log('⚠️ Current conversation not found in localStorage (may not be cached)');
      } catch (e) {
        console.log('⚠️ Error reading from localStorage:', e);
      }
      
      // Method 2: Check __NEXT_DATA__
      const nextDataScript = document.getElementById('__NEXT_DATA__');
      if (nextDataScript) {
        try {
          const nextData = JSON.parse(nextDataScript.textContent);
          console.log('📦 Found __NEXT_DATA__:', nextData);
          
          // Navigate through Next.js data structure to find conversation
          if (nextData.props?.pageProps?.serverResponse?.data) {
            const data = nextData.props.pageProps.serverResponse.data;
            const messages = extractMessagesFromAPIData(data, platform);
            if (messages.length > 0) {
              console.log('✅ Extracted from __NEXT_DATA__');
              return messages;
            }
          }
        } catch (e) {
          console.log('⚠️ Could not parse __NEXT_DATA__:', e);
        }
      }
      
      // Method 3: Search for React Fiber data
      const reactRoot = document.querySelector('#__next');
      if (reactRoot) {
        const fiberKey = Object.keys(reactRoot).find(key => key.startsWith('__reactFiber'));
        if (fiberKey) {
          console.log('🔍 Found React Fiber, searching for conversation data...');
          const fiber = reactRoot[fiberKey];
          const conversationData = findConversationInFiber(fiber);
          if (conversationData) {
            console.log('✅ Found conversation in React state:', conversationData);
            return extractMessagesFromAPIData(conversationData, platform);
          }
        }
      }
      
      // Method 4: Search all script tags for embedded data
      const scripts = document.querySelectorAll('script');
      for (const script of scripts) {
        if (script.textContent.includes('mapping') && script.textContent.includes('message')) {
          try {
            // Try to extract JSON-like data
            const jsonMatch = script.textContent.match(/\{[\s\S]*"mapping"[\s\S]*\}/);
            if (jsonMatch) {
              const data = JSON.parse(jsonMatch[0]);
              const messages = extractMessagesFromAPIData(data, platform);
              if (messages.length > 0) {
                console.log('✅ Extracted from script tag');
                return messages;
              }
            }
          } catch (e) {}
        }
      }
    }
    
    console.log('⚠️ No conversation data found in page state');
    return [];
    
  } catch (error) {
    console.error('❌ Error extracting from page state:', error);
    return [];
  }
}

// Recursively search React Fiber tree for conversation data
function findConversationInFiber(fiber, depth = 0, maxDepth = 15) {
  if (!fiber || depth > maxDepth) return null;
  
  // Check memoizedProps and memoizedState for conversation data
  if (fiber.memoizedProps?.conversation) {
    return fiber.memoizedProps.conversation;
  }
  if (fiber.memoizedState?.conversation) {
    return fiber.memoizedState.conversation;
  }
  if (fiber.memoizedProps?.value?.conversation) {
    return fiber.memoizedProps.value.conversation;
  }
  
  // Search child and sibling fibers
  if (fiber.child) {
    const result = findConversationInFiber(fiber.child, depth + 1, maxDepth);
    if (result) return result;
  }
  if (fiber.sibling) {
    const result = findConversationInFiber(fiber.sibling, depth + 1, maxDepth);
    if (result) return result;
  }
  
  return null;
}

// Comprehensive debug function to find conversation data anywhere in the page
function debugFindConversationData() {
  console.log('🔍 COMPREHENSIVE DEBUG: Searching for conversation data everywhere...');
  
  const results = {
    windowKeys: [],
    reactProps: [],
    scriptTags: [],
    localStorageKeys: [],
    sessionStorageKeys: [],
    globalVariables: []
  };
  
  // 1. Search window object keys
  console.log('1️⃣ Checking window object keys...');
  Object.keys(window).forEach(key => {
    if (key.toLowerCase().includes('chat') || 
        key.toLowerCase().includes('conversation') || 
        key.toLowerCase().includes('message')) {
      results.windowKeys.push({ key, value: window[key] });
      console.log(`   Found window.${key}:`, window[key]);
    }
  });
  
  // 2. Check localStorage
  console.log('2️⃣ Checking localStorage...');
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key.includes('chat') || key.includes('conversation') || key.includes('message')) {
        results.localStorageKeys.push({ key, preview: localStorage.getItem(key).substring(0, 100) });
        console.log(`   Found localStorage.${key}`);
      }
    }
  } catch (e) {
    console.log('   localStorage access error:', e);
  }
  
  // 3. Check sessionStorage
  console.log('3️⃣ Checking sessionStorage...');
  try {
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      if (key.includes('chat') || key.includes('conversation') || key.includes('message')) {
        results.sessionStorageKeys.push({ key, preview: sessionStorage.getItem(key).substring(0, 100) });
        console.log(`   Found sessionStorage.${key}`);
      }
    }
  } catch (e) {
    console.log('   sessionStorage access error:', e);
  }
  
  // 4. Search all React roots
  console.log('4️⃣ Searching React components...');
  const reactRoots = document.querySelectorAll('[data-reactroot], #__next, [id^="react-"]');
  reactRoots.forEach((root, idx) => {
    console.log(`   Checking React root ${idx}:`, root.id || root.className);
    const fiberKeys = Object.keys(root).filter(k => k.startsWith('__react'));
    fiberKeys.forEach(fiberKey => {
      console.log(`     Found fiber key: ${fiberKey}`);
      const fiber = root[fiberKey];
      if (fiber) {
        // Check all properties
        ['memoizedProps', 'memoizedState', 'stateNode', 'return'].forEach(prop => {
          if (fiber[prop]) {
            try {
              const propStr = JSON.stringify(fiber[prop]).substring(0, 200);
              if (propStr.includes('conversation') || propStr.includes('mapping')) {
                results.reactProps.push({ root: idx, fiberKey, prop, preview: propStr });
                console.log(`       ✓ Found data in fiber.${prop}`);
              }
            } catch (e) {
              // Circular reference or too large
            }
          }
        });
      }
    });
  });
  
  // 5. Search all script tags
  console.log('5️⃣ Checking script tags...');
  document.querySelectorAll('script').forEach((script, idx) => {
    const text = script.textContent;
    if (text.includes('conversation') && text.includes('mapping')) {
      results.scriptTags.push({ 
        index: idx, 
        id: script.id, 
        preview: text.substring(0, 200) 
      });
      console.log(`   Found conversation data in script tag #${idx}`, script.id);
    }
  });
  
  // 6. Check for global state management (Redux, Zustand, etc.)
  console.log('6️⃣ Checking for state management...');
  ['__REDUX_DEVTOOLS_EXTENSION__', '__ZUSTAND__', 'store'].forEach(key => {
    if (window[key]) {
      results.globalVariables.push({ key, type: typeof window[key] });
      console.log(`   Found ${key}`);
    }
  });
  
  // 7. Check __NEXT_DATA__ more thoroughly
  console.log('7️⃣ Checking __NEXT_DATA__ thoroughly...');
  const nextDataScript = document.getElementById('__NEXT_DATA__');
  if (nextDataScript) {
    try {
      const data = JSON.parse(nextDataScript.textContent);
      console.log('   __NEXT_DATA__ structure:', Object.keys(data));
      console.log('   Full __NEXT_DATA__:', data);
      
      // Deep search in __NEXT_DATA__
      function deepSearch(obj, path = '', depth = 0) {
        if (!obj || typeof obj !== 'object' || depth > 10) return;
        
        Object.keys(obj).forEach(key => {
          const newPath = path ? `${path}.${key}` : key;
          if (key.includes('conversation') || key.includes('mapping') || key.includes('message')) {
            console.log(`     ✓ Found interesting key at: ${newPath}`);
            console.log('       Value:', obj[key]);
          }
          if (typeof obj[key] === 'object') {
            deepSearch(obj[key], newPath, depth + 1);
          }
        });
      }
      
      deepSearch(data);
    } catch (e) {
      console.error('   Error parsing __NEXT_DATA__:', e);
    }
  }
  
  console.log('\n📊 DEBUG RESULTS:', results);
  console.log('\n💡 To inspect further, type: window.__memoryBridgeDebug.debugResults');
  window.__memoryBridgeDebug.debugResults = results;
  
  return results;
}

// Extract messages from API response data
function extractMessagesFromAPIData(data, platform) {
  console.log('Extracting messages from API data for platform:', platform);
  const messages = [];
  
  try {
    if (platform === 'chatgpt') {
      // Method 1: conversation-history structure (localStorage)
      if (data.pages && Array.isArray(data.pages)) {
        console.log('📦 Processing conversation-history pages structure');
        
        data.pages.forEach(page => {
          if (page.items && Array.isArray(page.items)) {
            console.log(`   Found ${page.items.length} conversation items`);
            
            page.items.forEach(item => {
              if (item.id && item.title) {
                console.log(`   Processing conversation: ${item.title}`);
                
                // Check if this is the current conversation (match URL)
                const currentConvoId = window.location.pathname.match(/\/c\/([a-f0-9-]+)/)?.[1];
                
                // For now, extract from the first conversation with mapping data
                // In a multi-conversation scenario, we'd need to match by ID
                if (item.mapping) {
                  const nodes = Object.values(item.mapping);
                  console.log(`   Found ${nodes.length} message nodes in mapping`);
                  
                  nodes.forEach(node => {
                    if (node.message && node.message.content && node.message.content.parts) {
                      const role = node.message.author.role;
                      const content = node.message.content.parts.join('\n');
                      
                      if (content && content.trim()) {
                        messages.push({
                          role: role === 'user' ? 'user' : 'assistant',
                          content: content.trim(),
                          timestamp: node.message.create_time || Date.now(),
                          conversationId: item.id
                        });
                      }
                    }
                  });
                }
              }
            });
          }
        });
      }
      
      // Method 2: Direct mapping structure (API response)
      if (messages.length === 0 && data.mapping) {
        console.log('📦 Processing direct mapping structure');
        const nodes = Object.values(data.mapping);
        
        nodes.forEach(node => {
          if (node.message && node.message.content && node.message.content.parts) {
            const role = node.message.author.role;
            const content = node.message.content.parts.join('\n');
            
            if (content && content.trim()) {
              messages.push({
                role: role === 'user' ? 'user' : 'assistant',
                content: content.trim(),
                timestamp: node.message.create_time || Date.now()
              });
            }
          }
        });
      }
      
      // Sort by timestamp
      messages.sort((a, b) => a.timestamp - b.timestamp);
    } else if (platform === 'claude') {
      // Claude typically uses a messages array
      if (data.messages && Array.isArray(data.messages)) {
        data.messages.forEach(msg => {
          if (msg.content) {
            messages.push({
              role: msg.role || (msg.sender === 'human' ? 'user' : 'assistant'),
              content: typeof msg.content === 'string' ? msg.content : msg.content[0]?.text || '',
              timestamp: msg.timestamp || Date.now()
            });
          }
        });
      }
    }
    
    console.log(`✅ Extracted ${messages.length} messages from API data`);
    return messages;
  } catch (error) {
    console.error('Error extracting from API data:', error);
    return [];
  }
}

// Function to scroll and load all messages
async function scrollToLoadAllMessages() {
  return new Promise((resolve) => {
    console.log('Starting auto-scroll to load all messages...');
    
    // Find the scrollable container
    const scrollContainer = findScrollContainer();
    
    if (!scrollContainer) {
      console.log('No scroll container found, using visible messages only');
      resolve();
      return;
    }
    
    const isDocumentScroll = scrollContainer === document.documentElement;
    let previousScrollHeight = scrollContainer.scrollHeight;
    let currentPosition = scrollContainer.scrollTop;
    let stableScrollCount = 0;
    let scrollStep = 0;
    const maxSteps = 50; // Maximum scroll steps
    
    console.log('Initial scroll height:', scrollContainer.scrollHeight);
    console.log('Initial scroll position:', currentPosition);
    
    const performScroll = () => {
      scrollStep++;
      
      // Check if scroll height changed (new content loaded)
      const currentScrollHeight = scrollContainer.scrollHeight;
      if (currentScrollHeight !== previousScrollHeight) {
        console.log(`Content loaded! Height: ${previousScrollHeight} → ${currentScrollHeight}`);
        previousScrollHeight = currentScrollHeight;
        stableScrollCount = 0;
      } else {
        stableScrollCount++;
      }
      
      // Stop if content is stable for 5 steps or reached max steps
      if (stableScrollCount >= 5) {
        console.log('Content stable for 5 iterations. Scroll complete.');
        // Scroll back to bottom
        if (isDocumentScroll) {
          window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
        } else {
          scrollContainer.scrollTop = scrollContainer.scrollHeight;
        }
        setTimeout(resolve, 1000);
        return;
      }
      
      if (scrollStep >= maxSteps) {
        console.log('Reached max scroll steps. Stopping.');
        setTimeout(resolve, 1000);
        return;
      }
      
      // Scroll upward incrementally (to load older messages)
      currentPosition = scrollContainer.scrollTop;
      
      if (currentPosition > 0) {
        // Scroll up by 500px or to top, whichever comes first
        const newPosition = Math.max(0, currentPosition - 500);
        
        if (isDocumentScroll) {
          window.scrollTo({ top: newPosition, behavior: 'instant' });
        } else {
          scrollContainer.scrollTop = newPosition;
        }
        
        console.log(`Step ${scrollStep}: Scrolling up from ${currentPosition} to ${newPosition}`);
        
        // Wait for content to load before next scroll
        setTimeout(performScroll, 1000);
      } else {
        // Already at top, wait a bit longer for final content load
        console.log('Reached top, waiting for final content load...');
        setTimeout(() => {
          // Check one more time for new content
          if (scrollContainer.scrollHeight !== previousScrollHeight) {
            console.log('New content appeared, continuing scroll...');
            previousScrollHeight = scrollContainer.scrollHeight;
            stableScrollCount = 0;
            setTimeout(performScroll, 1000);
          } else {
            console.log('All content loaded. Scroll complete.');
            // Scroll back to bottom
            if (isDocumentScroll) {
              window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
            } else {
              scrollContainer.scrollTop = scrollContainer.scrollHeight;
            }
            setTimeout(resolve, 1000);
          }
        }, 2000);
      }
    };
    
    // Start from bottom and scroll up
    if (isDocumentScroll) {
      window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' });
    } else {
      scrollContainer.scrollTop = scrollContainer.scrollHeight;
    }
    
    setTimeout(performScroll, 1000);
  });
}

// Find the main scrollable container for different platforms
function findScrollContainer() {
  console.log('Finding scroll container...');
  
  // Detect platform
  const hostname = window.location.hostname;
  let platform = 'unknown';
  if (hostname.includes('claude')) platform = 'claude';
  else if (hostname.includes('openai') || hostname.includes('chatgpt')) platform = 'chatgpt';
  else if (hostname.includes('deepseek')) platform = 'deepseek';
  else if (hostname.includes('gemini')) platform = 'gemini';
  
  console.log('Detected platform for scroll:', platform);
  
  // Strategy 1: Find element containing messages that is scrollable
  const messageElements = document.querySelectorAll('[data-message-author-role], [class*="message"]');
  console.log('Found', messageElements.length, 'message elements');
  
  if (messageElements.length > 0) {
    // Walk up the DOM tree from first message to find scrollable parent
    let parent = messageElements[0].parentElement;
    let depth = 0;
    
    while (parent && depth < 10) {
      const hasScroll = parent.scrollHeight > parent.clientHeight;
      const rect = parent.getBoundingClientRect();
      const isWideEnough = rect.width > 400;
      
      console.log(`Checking parent at depth ${depth}:`, {
        tag: parent.tagName,
        class: parent.className,
        hasScroll,
        scrollHeight: parent.scrollHeight,
        clientHeight: parent.clientHeight,
        width: rect.width
      });
      
      if (hasScroll && isWideEnough) {
        console.log('✓ Found scroll container at depth', depth);
        return parent;
      }
      
      parent = parent.parentElement;
      depth++;
    }
  }
  
  // Strategy 2: Find all scrollable elements and pick the largest one
  console.log('Strategy 1 failed, trying to find all scrollable elements...');
  const allElements = document.querySelectorAll('*');
  let bestCandidate = null;
  let bestScore = 0;
  
  allElements.forEach(element => {
    const hasScroll = element.scrollHeight > element.clientHeight + 10;
    if (!hasScroll) return;
    
    const rect = element.getBoundingClientRect();
    const isVisible = rect.width > 0 && rect.height > 0;
    const isWideEnough = rect.width > 400;
    
    if (isVisible && isWideEnough) {
      // Score based on size and position (prefer large, centered elements)
      const score = rect.width * rect.height;
      
      if (score > bestScore) {
        bestScore = score;
        bestCandidate = element;
        console.log('New best candidate:', {
          tag: element.tagName,
          class: element.className,
          width: rect.width,
          height: rect.height,
          scrollHeight: element.scrollHeight,
          score
        });
      }
    }
  });
  
  if (bestCandidate) {
    console.log('✓ Found scroll container using best candidate');
    return bestCandidate;
  }
  
  // Strategy 3: Use document scroll
  console.log('No scroll container found, using document scroll');
  return document.documentElement;
}

// Function to inject context into the target LLM's chat input
function injectContextToChat(context) {
  const extractor = new LLMMessageExtractor();
  const platform = extractor.platform;
  
  console.log('Injecting context to platform:', platform);
  console.log('Context to inject:', context);
  
  // Try multiple times with increasing delays
  let attempts = 0;
  const maxAttempts = 10;
  
  const tryInject = () => {
    attempts++;
    console.log(`Injection attempt ${attempts}/${maxAttempts}`);
    
    let inputElement;
    
    switch (platform) {
      case 'deepseek':
        inputElement = document.querySelector('textarea[placeholder*="Message"], textarea');
        break;
      
      case 'claude':
        // Try multiple selectors for Claude
        inputElement = document.querySelector('div[contenteditable="true"]') ||
                       document.querySelector('textarea') ||
                       document.querySelector('[data-testid*="input"]') ||
                       document.querySelector('.ProseMirror');
        break;
      
      case 'chatgpt':
        inputElement = document.querySelector('#prompt-textarea') ||
                       document.querySelector('textarea[placeholder*="Message"]') ||
                       document.querySelector('textarea');
        break;
      
      case 'gemini':
        inputElement = document.querySelector('.ql-editor[contenteditable="true"]') ||
                       document.querySelector('textarea[placeholder*="Enter"]') ||
                       document.querySelector('[aria-label*="prompt"]');
        break;
    }
    
    if (inputElement) {
      console.log('Found input element:', inputElement.tagName, inputElement.className);
      
      // Set the value
      if (inputElement.tagName === 'TEXTAREA') {
        inputElement.value = context;
        inputElement.dispatchEvent(new Event('input', { bubbles: true }));
        inputElement.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        // For contenteditable divs - try multiple methods
        inputElement.textContent = context;
        inputElement.innerText = context;
        
        // Create and dispatch input events
        const inputEvent = new Event('input', { bubbles: true, cancelable: true });
        const changeEvent = new Event('change', { bubbles: true, cancelable: true });
        inputElement.dispatchEvent(inputEvent);
        inputElement.dispatchEvent(changeEvent);
        
        // Trigger keyboard event to wake up the editor
        const keyEvent = new KeyboardEvent('keydown', { bubbles: true, cancelable: true });
        inputElement.dispatchEvent(keyEvent);
      }
      
      // Focus the input
      inputElement.focus();
      inputElement.click();
      
      console.log('Context injected successfully!');
    } else {
      console.log('Input element not found yet...');
      
      // Try again if not at max attempts
      if (attempts < maxAttempts) {
        setTimeout(tryInject, 1000);
      } else {
        console.error('Failed to find input element after', maxAttempts, 'attempts');
      }
    }
  };
  
  // Start first attempt after initial delay
  setTimeout(tryInject, 2000);
}

// Initialize
console.log('LLM Transfer Extension: Content script loaded');
