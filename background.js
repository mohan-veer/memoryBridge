// Background service worker - Handles tab management and data flow

const LLM_URLS = {
  'claude': 'https://claude.ai/new',
  'chatgpt': 'https://chatgpt.com/',
  'deepseek': 'https://chat.deepseek.com/',
  'gemini': 'https://gemini.google.com/app'
};

// Store selected messages temporarily
let transferData = {
  messages: [],
  targetPlatform: null
};

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'transferToLLM') {
    handleTransfer(request.messages, request.targetPlatform)
      .then(result => sendResponse(result))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true; // Keep channel open for async
  }
  
  if (request.action === 'getTransferData') {
    sendResponse({ success: true, data: transferData });
    return true;
  }
});

async function handleTransfer(messages, targetPlatform) {
  try {
    // Store transfer data
    transferData = {
      messages,
      targetPlatform,
      timestamp: Date.now()
    };
    
    // Format the context
    const formattedContext = formatContext(messages);
    
    // Open the target LLM in a new tab
    const targetUrl = LLM_URLS[targetPlatform];
    if (!targetUrl) {
      throw new Error('Invalid target platform');
    }
    
    const tab = await chrome.tabs.create({ 
      url: targetUrl,
      active: true 
    });
    
    // Wait for tab to load and check login status
    await waitForTabLoad(tab.id);
    
    // Check if user is logged in
    const loginStatus = await checkLoginStatus(tab.id);
    
    if (!loginStatus.isLoggedIn) {
      // Show notification about login requirement
      await chrome.tabs.sendMessage(tab.id, {
        action: 'showLoginRequired'
      });
      return { 
        success: false, 
        error: 'User not logged in',
        requiresLogin: true 
      };
    }
    
    // Inject the formatted context
    await chrome.tabs.sendMessage(tab.id, {
      action: 'injectContext',
      context: formattedContext
    });
    
    return { success: true, message: 'Context transferred successfully' };
    
  } catch (error) {
    console.error('Transfer error:', error);
    return { success: false, error: error.message };
  }
}

function formatContext(messages) {
  // Extract only assistant responses (no user queries)
  let context = "I'm continuing a conversation from another AI assistant. Here are the previous AI's responses:\n\n";
  
  // Filter only assistant messages
  const assistantMessages = messages.filter(msg => msg.role === 'assistant');
  
  // Format each assistant response
  assistantMessages.forEach((message, idx) => {
    context += `Response ${idx + 1}:\n`;
    context += `${truncateText(message.content, 500)}\n\n`;
  });
  
  // Add a note about continuing
  context += "---\n";
  context += "Based on these previous responses, please help me continue this discussion.";
  
  return context;
}

function truncateText(text, maxLength) {
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength) + '...';
}

async function waitForTabLoad(tabId) {
  return new Promise((resolve) => {
    const listener = (id, changeInfo) => {
      if (id === tabId && changeInfo.status === 'complete') {
        chrome.tabs.onUpdated.removeListener(listener);
        // Add extra delay for dynamic content
        setTimeout(resolve, 2000);
      }
    };
    chrome.tabs.onUpdated.addListener(listener);
    
    // Timeout after 30 seconds
    setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    }, 30000);
  });
}

async function checkLoginStatus(tabId) {
  try {
    const response = await chrome.tabs.sendMessage(tabId, {
      action: 'checkLogin'
    });
    return response;
  } catch (error) {
    console.error('Error checking login status:', error);
    return { success: false, isLoggedIn: false };
  }
}

// Listen for tab updates to inject context when ready
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && transferData.messages.length > 0) {
    const url = tab.url || '';
    
    // Check if this is the target platform
    const isTargetPlatform = Object.entries(LLM_URLS).some(([platform, platformUrl]) => {
      return url.includes(new URL(platformUrl).hostname) && 
             platform === transferData.targetPlatform;
    });
    
    if (isTargetPlatform) {
      // Small delay to ensure page is ready
      setTimeout(() => {
        checkLoginStatus(tabId).then(loginStatus => {
          if (loginStatus.isLoggedIn) {
            const formattedContext = formatContext(transferData.messages);
            chrome.tabs.sendMessage(tabId, {
              action: 'injectContext',
              context: formattedContext
            }).catch(err => console.error('Injection error:', err));
          }
        });
      }, 2000);
    }
  }
});

console.log('LLM Transfer Extension: Background script loaded');
