// Popup script - Handles UI interactions

const MAX_SELECTIONS = 10;

let allMessages = [];
let selectedMessages = [];
let targetPlatform = null;
let currentPlatform = null;

// DOM elements
const messagesContainer = document.getElementById('messagesContainer');
const selectedCount = document.getElementById('selectedCount');
const messageCounter = document.getElementById('messageCounter');
const transferBtn = document.getElementById('transferBtn');
const refreshBtn = document.getElementById('refreshBtn');
const selectAllBtn = document.getElementById('selectAllBtn');
const selectAllCheckbox = document.getElementById('selectAllCheckbox');
const statusMessage = document.getElementById('statusMessage');
const llmButtons = document.querySelectorAll('.llm-button');

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  loadMessages();
  setupEventListeners();
});

function setupEventListeners() {
  // LLM selection buttons
  llmButtons.forEach(button => {
    button.addEventListener('click', () => {
      llmButtons.forEach(btn => btn.classList.remove('selected'));
      button.classList.add('selected');
      targetPlatform = button.dataset.llm;
      updateTransferButton();
    });
  });

  // Transfer button
  transferBtn.addEventListener('click', handleTransfer);

  // Refresh button
  refreshBtn.addEventListener('click', loadMessages);

  // Select all
  selectAllBtn.addEventListener('click', toggleSelectAll);
  selectAllCheckbox.addEventListener('change', toggleSelectAll);
}

async function loadMessages() {
  showStatus('Loading all messages (scrolling chat history)...', 'info');
  messagesContainer.innerHTML = '<div class="empty-state">⏳ Scrolling to load all messages...<br><small>This may take 10-20 seconds</small></div>';
  
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    const response = await chrome.tabs.sendMessage(tab.id, {
      action: 'getMessages'
    });

    if (response.success) {
      allMessages = response.messages;
      currentPlatform = response.platform;
      hideCurrentPlatformButton();
      displayMessages();
      showStatus(`Loaded ${response.messages.length} messages successfully`, 'success');
      setTimeout(hideStatus, 2000);
    } else {
      throw new Error('Failed to load messages');
    }
  } catch (error) {
    console.error('Error loading messages:', error);
    showStatus('Error: Make sure you\'re on a supported LLM page (DeepSeek, Claude, ChatGPT, Gemini)', 'error');
    messagesContainer.innerHTML = '<div class="empty-state">Unable to load messages. Please refresh the page and try again.</div>';
  }
}

function hideCurrentPlatformButton() {
  llmButtons.forEach(button => {
    if (button.dataset.llm === currentPlatform) {
      button.classList.add('hidden');
    } else {
      button.classList.remove('hidden');
    }
  });
}

function displayMessages() {
  if (allMessages.length === 0) {
    messagesContainer.innerHTML = '<div class="empty-state">No messages found in this conversation</div>';
    return;
  }

  // Filter only assistant messages
  const assistantMessages = [];
  for (let i = 0; i < allMessages.length; i++) {
    if (allMessages[i] && allMessages[i].role === 'assistant') {
      assistantMessages.push({
        message: allMessages[i],
        originalIndex: i
      });
    }
  }

  messagesContainer.innerHTML = '';

  // Display all assistant messages, but can only select up to MAX_SELECTIONS
  assistantMessages.forEach((item, idx) => {
    const messageDiv = document.createElement('div');
    messageDiv.style.marginBottom = '12px';

    // Show only assistant messages with their original index for tracking
    const assistantItem = createMessageItem(item.message, Math.floor(item.originalIndex / 2), 'assistant');
    messageDiv.appendChild(assistantItem);

    messagesContainer.appendChild(messageDiv);
  });

  updateCounter();
}

function createMessageItem(message, exchangeIndex, type) {
  const item = document.createElement('div');
  item.className = 'message-item';
  item.dataset.index = exchangeIndex;
  item.dataset.type = type;

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.dataset.index = exchangeIndex;
  checkbox.dataset.type = type;

  const content = document.createElement('div');
  content.className = 'message-content';

  const role = document.createElement('div');
  role.className = 'message-role';
  role.textContent = '🤖 Assistant';

  const text = document.createElement('div');
  text.className = 'message-text';
  text.textContent = truncateText(message.content, 150);

  content.appendChild(role);
  content.appendChild(text);
  item.appendChild(checkbox);
  item.appendChild(content);

  // Click handlers
  checkbox.addEventListener('change', (e) => {
    e.stopPropagation();
    handleMessageSelection(exchangeIndex, checkbox.checked);
  });

  item.addEventListener('click', (e) => {
    if (e.target !== checkbox) {
      checkbox.checked = !checkbox.checked;
      handleMessageSelection(exchangeIndex, checkbox.checked);
    }
  });

  return item;
}

function handleMessageSelection(exchangeIndex, isSelected) {
  const startIndex = exchangeIndex * 2;
  const assistantMessage = allMessages[startIndex + 1]; // Get only assistant message

  if (isSelected) {
    // Check if we can add more selections
    if (selectedMessages.length >= MAX_SELECTIONS) {
      showStatus(`Maximum ${MAX_SELECTIONS} responses allowed`, 'error');
      setTimeout(hideStatus, 2000);
      // Uncheck the checkbox
      const checkbox = document.querySelector(`input[data-index="${exchangeIndex}"][data-type="assistant"]`);
      if (checkbox) checkbox.checked = false;
      return;
    }

    // Add assistant message only
    if (assistantMessage && !selectedMessages.includes(assistantMessage)) {
      selectedMessages.push(assistantMessage);
    }
    
    // Mark only the assistant item as selected
    const item = document.querySelector(`.message-item[data-index="${exchangeIndex}"][data-type="assistant"]`);
    if (item) item.classList.add('selected');
  } else {
    // Remove the assistant message
    selectedMessages = selectedMessages.filter(msg => msg !== assistantMessage);

    // Unmark the assistant item
    const item = document.querySelector(`.message-item[data-index="${exchangeIndex}"][data-type="assistant"]`);
    if (item) item.classList.remove('selected');
  }

  updateCounter();
  updateTransferButton();
}

function toggleSelectAll() {
  const isChecked = selectAllCheckbox.checked;
  const checkboxes = messagesContainer.querySelectorAll('input[type="checkbox"]');
  
  if (isChecked) {
    // Select up to MAX_SELECTIONS assistant messages
    const maxToSelect = Math.min(Math.floor(allMessages.length / 2), MAX_SELECTIONS);
    selectedMessages = [];
    
    // Get only assistant messages
    for (let i = 0; i < maxToSelect; i++) {
      const assistantMsg = allMessages[i * 2 + 1];
      if (assistantMsg) selectedMessages.push(assistantMsg);
    }
    
    checkboxes.forEach((cb, idx) => {
      if (idx < maxToSelect) {
        cb.checked = true;
        cb.closest('.message-item').classList.add('selected');
      }
    });
  } else {
    // Deselect all
    selectedMessages = [];
    checkboxes.forEach(cb => {
      cb.checked = false;
      cb.closest('.message-item').classList.remove('selected');
    });
  }

  updateCounter();
  updateTransferButton();
}

function updateCounter() {
  const responseCount = selectedMessages.length;
  selectedCount.textContent = `${responseCount} / ${MAX_SELECTIONS}`;
  
  if (responseCount === 0) {
    messageCounter.textContent = 'No responses selected';
  } else if (responseCount === 1) {
    messageCounter.textContent = '1 response selected';
  } else {
    messageCounter.textContent = `${responseCount} responses selected`;
  }
}

function updateTransferButton() {
  const canTransfer = selectedMessages.length > 0 && targetPlatform !== null;
  transferBtn.disabled = !canTransfer;
}

async function handleTransfer() {
  if (selectedMessages.length === 0) {
    showStatus('Please select at least one response', 'error');
    return;
  }

  if (!targetPlatform) {
    showStatus('Please select a target LLM', 'error');
    return;
  }

  showStatus('Transferring...', 'info');
  transferBtn.disabled = true;

  try {
    const response = await chrome.runtime.sendMessage({
      action: 'transferToLLM',
      messages: selectedMessages,
      targetPlatform: targetPlatform
    });

    if (response.success) {
      showStatus('Transfer initiated! Switching to ' + targetPlatform + '...', 'success');
      setTimeout(() => {
        window.close();
      }, 1500);
    } else if (response.requiresLogin) {
      showStatus('Please log in to ' + targetPlatform + ' and try again', 'error');
      transferBtn.disabled = false;
    } else {
      throw new Error(response.error || 'Transfer failed');
    }
  } catch (error) {
    console.error('Transfer error:', error);
    showStatus('Transfer failed: ' + error.message, 'error');
    transferBtn.disabled = false;
  }
}

function showStatus(message, type) {
  statusMessage.textContent = message;
  statusMessage.className = `status-message ${type}`;
  statusMessage.style.display = 'block';
}

function hideStatus() {
  statusMessage.style.display = 'none';
}

function truncateText(text, maxLength) {
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength) + '...';
}
