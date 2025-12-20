// Global variables
let novels = [];
let currentNovelId = null;
let currentChapterId = null;
let isSpeaking = false;
let currentView = 'novels'; // Track current view name
let viewStack = ['novels']; // Track navigation

// Speech synthesis globals
let synth = window.speechSynthesis;
let voices = [];
let allVoices = [];
let voicesLoaded = false;
let speechInitialized = false;

// Initialize the app
document.addEventListener('DOMContentLoaded', function () {
    loadNovelsFromStorage();
    renderNovelList();

    // Reset speech synthesis state on page load
    speechSynthesis.cancel();

    // Ensure voices are loaded before populating
    if (speechSynthesis.onvoiceschanged !== undefined) {
        speechSynthesis.onvoiceschanged = function () {
            console.log('Voices loaded, count:', speechSynthesis.getVoices().length);
            populateVoiceSelect();
            loadSpeechSettings();
        };
        // Initial call in case voices are already loaded
        populateVoiceSelect();
    } else {
        // Fallback for browsers that don't support onvoiceschanged
        setTimeout(() => {
            populateVoiceSelect();
            loadSpeechSettings();
        }, 100);
    }

    // Auto-save current chapter every 30 seconds
    setInterval(autoSave, 30000);

    // Apply theme on load
    applyTheme();

    // Apply theme on load
    applyTheme();

    // Restore state or show initial view
    if (!loadAppState()) {
        showView('novels');
    }
});

function saveAppState() {
    const state = {
        view: currentView,
        novelId: currentNovelId,
        chapterId: currentChapterId,
        stack: viewStack
    };
    localStorage.setItem('appState', JSON.stringify(state));
}

function loadAppState() {
    const stateJson = localStorage.getItem('appState');
    if (!stateJson) return false;

    try {
        const state = JSON.parse(stateJson);

        // Restore data
        currentNovelId = state.novelId;
        currentChapterId = state.chapterId;
        viewStack = state.stack || ['novels'];

        // Restore view
        if (state.view) {
            // Special handling for views requiring data
            if (state.view === 'chapters' && currentNovelId) {
                const novel = novels.find(n => n.id === currentNovelId);
                if (novel) {
                    document.getElementById('novelTitle').textContent = novel.title;
                    renderChapterList();
                    showView(state.view);
                    return true;
                }
            } else if (state.view === 'reading' && currentNovelId && currentChapterId) {
                // Determine if we need to set up the reading view
                const novel = novels.find(n => n.id === currentNovelId);
                const chapter = novel ? novel.chapters.find(c => c.id === currentChapterId) : null;

                if (chapter) {
                    // Pre-populate hidden inputs for enterReadingMode/editCurrentChapter to work
                    document.getElementById('chapterTitle').value = chapter.title;
                    document.getElementById('chapterContent').value = chapter.content;

                    enterReadingMode();
                    return true;
                }
            } else if (state.view === 'editor') {
                // Try to restore editor state
                if (currentNovelId) {
                    editCurrentChapter();
                    return true;
                }
            }

            // Fallback for simple views
            showView(state.view);
            return true;
        }
    } catch (e) {
        console.error('Failed to load state', e);
        return false;
    }
    return false;
}

// Load speech settings from localStorage
function loadSpeechSettings() {
    const savedSettings = localStorage.getItem('speechSettings');
    if (savedSettings) {
        const settings = JSON.parse(savedSettings);

        // Apply saved settings
        setTimeout(() => {
            // Set voice
            if (settings.voiceName) {
                const voiceSelect = document.getElementById('ttsVoiceSelect');
                if (voiceSelect) voiceSelect.value = settings.voiceName;
            }

            // Set rate
            if (settings.rate) {
                const speechRate = document.getElementById('speechRate');
                const rateValue = document.getElementById('rateValue');
                if (speechRate) speechRate.value = settings.rate;
                if (rateValue) rateValue.textContent = settings.rate + 'x';
            }

            // Set pitch
            if (settings.pitch) {
                const speechPitch = document.getElementById('speechPitch');
                const pitchValue = document.getElementById('pitchValue');
                if (speechPitch) speechPitch.value = settings.pitch;
                if (pitchValue) pitchValue.textContent = settings.pitch.toFixed(1);
            }
        }, 500); // Delay to ensure voices are loaded
    }
}

// Save speech settings to localStorage
function saveSpeechSettings() {
    const voiceSelect = document.getElementById('ttsVoiceSelect');
    const speechRate = document.getElementById('ttsSpeedSlider');
    const speechPitch = document.getElementById('speechPitch');

    const settings = {
        voiceName: voiceSelect ? voiceSelect.value : null,
        rate: speechRate ? parseFloat(speechRate.value) : 0.9,
        pitch: speechPitch ? parseFloat(speechPitch.value) : 1.0
    };

    localStorage.setItem('speechSettings', JSON.stringify(settings));
}

// Theme management
function toggleTheme() {
    const html = document.documentElement;
    const currentTheme = html.classList.contains('dark') ? 'dark' : 'light';
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';

    if (newTheme === 'dark') {
        html.classList.add('dark');
    } else {
        html.classList.remove('dark');
    }

    localStorage.setItem('theme', newTheme);
}

function applyTheme() {
    const theme = localStorage.getItem('theme') || 'light';
    if (theme === 'dark') {
        document.documentElement.classList.add('dark');
    } else {
        document.documentElement.classList.remove('dark');
    }
}

// Reading mode functions
function enterReadingMode() {
    // Auto-save before entering reading mode (without notification)
    if (currentChapterId && currentNovelId) {
        saveChapterSilently();
    }

    // Get content
    const title = document.getElementById('chapterTitle').value || 'Untitled Chapter';
    const content = document.getElementById('chapterContent').value;

    // Format content for reading (convert newlines to paragraphs)
    const formattedContent = content.split('\n\n').map(paragraph =>
        paragraph.trim() ? `<p class="px-4">${paragraph.trim().replace(/\n/g, '<br>')}</p>` : ''
    ).join('');

    // Populate reading view
    // Populate reading view
    document.getElementById('readingHeaderTitle').textContent = title;
    document.getElementById('readingTitleDisplay').textContent = title;

    const readingText = document.getElementById('readingText');
    readingText.innerHTML = formattedContent;

    // Apply saved settings
    loadReadingSettings();

    // Populate chapter dropdown if we still had one (we might remove it or move it)
    // populateChapterDropdown();

    // Show reading view
    showView('reading'); // We need to ensure showView handles the transparency/hiding of others
    document.getElementById('readingView').style.display = 'block';

    // Reset Overlays
    document.getElementById('readingView').classList.remove('show-bars', 'show-settings');
}

// UI Interaction Functions
function toggleOverlays(event) {
    // Don't toggle if clicking on controls
    if (event.target.closest('.overlay-bar') ||
        event.target.closest('.bottom-sheet') ||
        event.target.closest('button') ||
        event.target.closest('input')) {
        return;
    }

    const view = document.getElementById('readingView');
    view.classList.toggle('show-bars');

    // If hiding bars, also hide settings
    if (!view.classList.contains('show-bars')) {
        view.classList.remove('show-settings');
        document.getElementById('settingsOverlay').classList.add('hidden');
    }
}

function openSettings() {
    document.getElementById('readingView').classList.add('show-bars', 'show-settings');
    document.getElementById('settingsOverlay').classList.remove('hidden');

    // Initialize settings
    populateVoiceSelect();
    updatePopupValues();
}

function closeSettings() {
    document.getElementById('readingView').classList.remove('show-settings');
    document.getElementById('settingsOverlay').classList.add('hidden');
}

// Appearance Settings
function setFont(fontName) {
    const text = document.getElementById('readingText');
    const title = document.getElementById('readingTitleDisplay');

    // Remove all font classes
    text.classList.remove('font-roboto', 'font-lora', 'font-dyslexic');
    title.classList.remove('font-roboto', 'font-lora', 'font-dyslexic');

    // Reset buttons
    document.querySelectorAll('[id^="btn-font-"]').forEach(btn => {
        btn.classList.remove('bg-blue-600', 'text-white');
        btn.classList.add('text-gray-400', 'hover:text-white');
    });

    // Add new class
    if (fontName !== 'default') {
        text.classList.add(`font-${fontName}`);
        title.classList.add(`font-${fontName}`);
    } else {
        text.classList.add('font-roboto'); // Default
    }

    // Highlight button
    const activeBtn = document.getElementById(`btn-font-${fontName === 'default' ? 'roboto' : fontName}`);
    if (activeBtn) {
        activeBtn.classList.remove('text-gray-400', 'hover:text-white');
        activeBtn.classList.add('bg-blue-600', 'text-white');
    }

    saveReadingSettings();
}

function updateFontSize(size) {
    const text = document.getElementById('readingText');
    const title = document.getElementById('readingTitleDisplay');
    text.style.fontSize = `${size}px`;
    title.style.fontSize = `${parseInt(size) * 1.5}px`;
    // Update slider if calling programmatically
    document.getElementById('sizeSlider').value = size;
    saveReadingSettings();
}

function toggleIndent(enabled) {
    const text = document.getElementById('readingText');
    if (enabled) {
        text.classList.add('indent-8');
    } else {
        text.classList.remove('indent-8');
    }
    document.getElementById('textIndent').checked = enabled;
    saveReadingSettings();
}

function toggleBionic(enabled) {
    // Simplified bionic reading simulation (bolding first letters)
    // In a real app, this would be more complex and require re-parsing
    // For now, toggle a class that might semi-bold everything or just save state
    const text = document.getElementById('readingText');
    if (enabled) {
        text.classList.add('font-medium'); // Placeholder for bionic effect
    } else {
        text.classList.remove('font-medium');
    }
    document.getElementById('bionicMode').checked = enabled;
    saveReadingSettings();
}

function setTextAlign(align) {
    const text = document.getElementById('readingText');
    text.style.textAlign = align;

    // Update buttons
    document.querySelectorAll('.layout-btn').forEach(btn => btn.classList.remove('active'));
    document.getElementById(`align-${align}`).classList.add('active');

    saveReadingSettings();
}

function updateLineHeight(value) {
    document.getElementById('readingText').style.lineHeight = value;
    document.getElementById('lineHeightVal').textContent = value;
    saveReadingSettings();
}

function updateParaSpacing(value) {
    const style = document.createElement('style');
    style.id = 'para-spacing-style';
    style.innerHTML = `#readingText p { margin-bottom: ${value}em !important; }`;

    const existing = document.getElementById('para-spacing-style');
    if (existing) existing.remove();
    document.head.appendChild(style);

    document.getElementById('paraSpacingVal').textContent = `${value}em`;
    saveReadingSettings();
}

function setTheme(bg, text) {
    const view = document.getElementById('readingView');
    view.style.backgroundColor = bg;
    view.style.color = text;

    // Update text content colors specifically if needed
    document.getElementById('readingText').style.color = text;
    document.getElementById('readingTitleDisplay').style.color = text === '#1f2937' ? '#111827' : '#e5e7eb'; // Darker title for light mode

    // Highlight active swatch directly
    document.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('active'));
    // Find swatch with matching onclick (simplistic) or via data attribute
    // For now, we save raw values
    saveReadingSettings();
}

function saveReadingSettings() {
    const settings = {
        fontSize: document.getElementById('readingText').style.fontSize || '18px',
        lineHeight: document.getElementById('readingText').style.lineHeight || '1.8',
        textAlign: document.getElementById('readingText').style.textAlign || 'left',
        // ... add other properties
    };
    localStorage.setItem('novelFireSettings', JSON.stringify(settings));
}

function loadReadingSettings() {
    const saved = JSON.parse(localStorage.getItem('novelFireSettings'));
    if (saved) {
        if (saved.fontSize) updateFontSize(parseInt(saved.fontSize));
        if (saved.lineHeight) updateLineHeight(saved.lineHeight);
        if (saved.textAlign) setTextAlign(saved.textAlign);
    }
}

function populateChapterDropdown() {
    const chapterSelector = document.getElementById('chapterSelector');
    if (!chapterSelector || !currentNovelId) return;

    const novel = novels.find(n => n.id === currentNovelId);
    if (!novel) return;

    // Populate dropdown with chapters
    chapterSelector.innerHTML = novel.chapters.map((chapter, index) =>
        `<option value="${chapter.id}" ${chapter.id === currentChapterId ? 'selected' : ''}>
            Chapter ${index + 1}: ${chapter.title}
        </option>`
    ).join('');
}

function selectChapterFromDropdown() {
    const chapterSelector = document.getElementById('chapterSelector');
    if (!chapterSelector) return;

    const chapterId = parseInt(chapterSelector.value);
    if (chapterId && chapterId !== currentChapterId) {
        // Stop any ongoing speech
        if (speechSynthesis.speaking) {
            stopSpeech();
        }

        // Select the new chapter
        selectChapter(chapterId);
    }
}

function exitReadingMode() {
    // Stop any ongoing speech
    if (speechSynthesis.speaking) {
        stopSpeech();
    }

    // Show header, hide reading view
    document.querySelector('header').style.display = 'block';
    document.getElementById('readingView').style.display = 'none';

    // Return to chapters view instead of editor
    showView('chapters');

    // Reset inputs but keep them populated for potential editing
    const chapterTitle = document.getElementById('chapterTitle');
    const chapterContent = document.getElementById('chapterContent');

    if (chapterTitle) {
        chapterTitle.disabled = false;
        chapterTitle.classList.remove('bg-transparent', 'cursor-default');
        chapterTitle.classList.add('border-b-2', 'border-gray-300', 'dark:border-gray-600', 'focus:border-blue-500');
    }

    if (chapterContent) {
        chapterContent.disabled = false;
        chapterContent.classList.remove('bg-gray-50', 'dark:bg-gray-800', 'cursor-default');
        chapterContent.classList.add('bg-white', 'dark:bg-gray-700');
    }

    // Page title handled by showView
    // document.getElementById('pageTitle').textContent = 'Edit Chapter';
}

function editCurrentChapter() {
    // Stop speech if active
    if (speechSynthesis.speaking) {
        stopSpeech();
    }

    // Hide reading view
    document.getElementById('readingView').style.display = 'none';

    // Show editor view manually (bypassing showView guard)
    document.getElementById('novelsView').style.display = 'none';
    document.getElementById('chaptersView').style.display = 'none';
    document.getElementById('editorView').style.display = 'block';

    // Show header
    document.querySelector('header').style.display = 'block';

    // Update header elements
    document.getElementById('pageTitle').textContent = 'Edit Chapter';
    document.getElementById('backBtn').style.display = 'block';

    // Update navigation stack
    // We want Back to go to Chapter List, which is usually previous in stack
    // If not, we might need to adjust viewStack, but simplest is to assume existing stack is OK
    // or push editor if we want deep nesting.
    // For now, let's just make sure we are "in" the editor.
}
// Novel management


// Novel management
function loadNovelsFromStorage() {
    const stored = localStorage.getItem('novels');
    if (stored) {
        novels = JSON.parse(stored);
    }
}

function saveNovelsToStorage() {
    localStorage.setItem('novels', JSON.stringify(novels));
}

function renderNovelList() {
    const novelList = document.getElementById('novelList');
    if (!novelList) return;

    if (novels.length === 0) {
        novelList.innerHTML = `
            <div class="text-center py-8">
                <i class="fas fa-book text-4xl text-gray-300 dark:text-gray-600 mb-4"></i>
                <p class="text-gray-500 dark:text-gray-400">No novels yet. Create your first novel!</p>
            </div>
        `;
        return;
    }

    novelList.innerHTML = novels.map(novel => `
        <div class="p-4 border border-gray-200 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors">
            <div class="flex justify-between items-start">
                <div class="flex-1 cursor-pointer" onclick="selectNovel(${novel.id})">
                    <h3 class="font-semibold text-gray-800 dark:text-white mb-1">${novel.title}</h3>
                    <p class="text-sm text-gray-500 dark:text-gray-400">${novel.chapters.length} chapter${novel.chapters.length !== 1 ? 's' : ''}</p>
                    <p class="text-xs text-gray-400 dark:text-gray-500 mt-1">Updated ${formatDate(novel.updatedAt)}</p>
                </div>
                <button onclick="event.stopPropagation(); deleteNovel(${novel.id})" class="ml-2 text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 p-1">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
        </div>
    `).join('');
}

function addNewNovel() {
    const title = prompt('Enter novel title:');
    if (!title || !title.trim()) return;

    const newNovel = {
        id: Date.now(),
        title: title.trim(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        chapters: []
    };

    novels.unshift(newNovel);
    saveNovelsToStorage();
    renderNovelList();
    selectNovel(newNovel.id);
}

function selectNovel(novelId) {
    currentNovelId = novelId;
    const novel = novels.find(n => n.id === novelId);
    if (!novel) return;

    // Update UI
    document.getElementById('novelTitle').textContent = novel.title;
    renderChapterList();

    // Update stack
    if (viewStack[viewStack.length - 1] !== 'chapters') {
        viewStack.push('chapters');
    }

    showView('chapters');
}

function deleteNovel(novelId) {
    if (!confirm('Are you sure you want to delete this novel and all its chapters?')) return;

    novels = novels.filter(n => n.id !== novelId);
    saveNovelsToStorage();
    renderNovelList();

    if (currentNovelId === novelId) {
        currentNovelId = null;
        currentChapterId = null;
        showView('novels');
    }
}

// Chapter management
function renderChapterList() {
    const chapterList = document.getElementById('chapterList');
    if (!chapterList || !currentNovelId) return;

    const novel = novels.find(n => n.id === currentNovelId);
    if (!novel) return;

    if (novel.chapters.length === 0) {
        chapterList.innerHTML = `
            <div class="text-center py-8">
                <i class="fas fa-file-alt text-4xl text-gray-300 dark:text-gray-600 mb-4"></i>
                <p class="text-gray-500 dark:text-gray-400">No chapters yet. Add your first chapter!</p>
            </div>
        `;
        return;
    }

    chapterList.innerHTML = novel.chapters.map((chapter, index) => `
        <div class="p-4 border border-gray-200 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors">
            <div class="flex justify-between items-start">
                <div class="flex-1 cursor-pointer" onclick="selectChapter(${chapter.id})">
                    <h3 class="font-semibold text-gray-800 dark:text-white mb-1">Chapter ${index + 1}: ${chapter.title}</h3>
                    <p class="text-sm text-gray-500 dark:text-gray-400">${countWords(chapter.content)} words</p>
                    <p class="text-xs text-gray-400 dark:text-gray-500 mt-1">Updated ${formatDate(chapter.updatedAt)}</p>
                </div>
                <button onclick="event.stopPropagation(); deleteChapter(${chapter.id})" class="ml-2 text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 p-1">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
        </div>
    `).join('');
}

function addNewChapter() {
    if (!currentNovelId) return;

    const novel = novels.find(n => n.id === currentNovelId);
    if (!novel) return;

    const title = prompt('Enter chapter title:');
    if (!title || !title.trim()) return;

    const newChapter = {
        id: Date.now(),
        title: title.trim(),
        content: '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
    };

    novel.chapters.push(newChapter);
    novel.updatedAt = new Date().toISOString();
    saveNovelsToStorage();
    renderChapterList();
    selectChapter(newChapter.id);
}

function selectChapter(chapterId) {
    if (!currentNovelId) return;

    currentChapterId = chapterId;
    const novel = novels.find(n => n.id === currentNovelId);
    if (!novel) return;

    const chapter = novel.chapters.find(c => c.id === chapterId);
    if (!chapter) return;

    // Update UI (hidden inputs for compatibility with save functions)
    document.getElementById('chapterTitle').value = chapter.title;
    document.getElementById('chapterContent').value = chapter.content;
    updateWordCount();

    // Enter reading mode directly
    enterReadingMode();
}

function saveChapter() {
    if (!currentNovelId || !currentChapterId) return;

    const novel = novels.find(n => n.id === currentNovelId);
    if (!novel) return;

    const chapter = novel.chapters.find(c => c.id === currentChapterId);
    if (!chapter) return;

    // Update chapter
    chapter.title = document.getElementById('chapterTitle').value || 'Untitled Chapter';
    chapter.content = document.getElementById('chapterContent').value;
    chapter.updatedAt = new Date().toISOString();

    novel.updatedAt = new Date().toISOString();
    saveNovelsToStorage();

    // Update UI
    renderChapterList();
    showNotification('Chapter saved!', 'success');
}

function saveChapterSilently() {
    if (!currentNovelId || !currentChapterId) return;

    const novel = novels.find(n => n.id === currentNovelId);
    if (!novel) return;

    const chapter = novel.chapters.find(c => c.id === currentChapterId);
    if (!chapter) return;

    chapter.title = document.getElementById('chapterTitle').value;
    chapter.content = document.getElementById('chapterContent').value;
    chapter.updatedAt = new Date().toISOString();

    saveNovelsToStorage();
    // No notification shown
}

function deleteChapter(chapterId = null) {
    if (!currentNovelId) return;

    // If no specific ID provided, try to use current (fallback for keyboard shortcut etc)
    const targetId = chapterId || currentChapterId;
    if (!targetId) return;

    if (!confirm('Are you sure you want to delete this chapter?')) return;

    const novel = novels.find(n => n.id === currentNovelId);
    if (!novel) return;

    novel.chapters = novel.chapters.filter(c => c.id !== targetId);
    novel.updatedAt = new Date().toISOString();
    saveNovelsToStorage();

    // If we deleted the currently active chapter, reset currentChapterId
    if (currentChapterId === targetId) {
        currentChapterId = null;
    }

    renderChapterList();
    showView('chapters');
    showNotification('Chapter deleted', 'info');
}

function autoSave() {
    if (currentChapterId && currentNovelId) {
        saveChapterSilently();
    }
}

// Test function for voice selection (call from console)
function testVoiceSelection() {
    const voices = speechSynthesis.getVoices();
    console.log('Available voices:');
    voices.forEach((v, i) => console.log(`${i}: ${v.name}`));

    // Test with voice at index 3
    if (voices.length > 3) {
        const testUtterance = new SpeechSynthesisUtterance('Testing voice selection');
        testUtterance.voice = voices[3];
        console.log('Testing with voice:', voices[3].name);
        speechSynthesis.speak(testUtterance);
    }
}

// Test function for localStorage
function testLocalStorage() {
    console.log('preferredVoice in localStorage:', localStorage.getItem('preferredVoice'));
    console.log('speechSettings in localStorage:', localStorage.getItem('speechSettings'));
}

// Helper to wait for voices to be loaded
function waitForVoices() {
    return new Promise((resolve) => {
        const voices = speechSynthesis.getVoices();
        if (voices.length > 0) {
            resolve(voices);
            return;
        }

        // Add a timeout in case onvoiceschanged never fires
        const timeoutId = setTimeout(() => {
            console.warn('waitForVoices timed out, resolving with what we have');
            resolve(speechSynthesis.getVoices());
        }, 2000);

        speechSynthesis.onvoiceschanged = function () {
            const voices = speechSynthesis.getVoices();
            if (voices.length > 0) {
                clearTimeout(timeoutId);
                console.log('Voices loaded:', voices.length);
                resolve(voices);
            }
        };
    });
}

// Speech synthesis - rewritten for paragraph-based tracking
let currentUtterance = null;
let isPaused = false;
let speechParagraphs = [];
let currentParagraphIndex = 0;
let chromeWorkaroundInterval = null;
let isSpeechActive = false;

function populateVoiceSelect() {
    const voiceSelect = document.getElementById('ttsVoiceSelect');
    if (!voiceSelect) return;

    voices = speechSynthesis.getVoices();
    voiceSelect.innerHTML = '';

    const isMobile = /Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

    if (voices.length === 0) {
        voiceSelect.innerHTML = '<option value="">No voices available</option>';
        return;
    }

    // Filter to English only for simplicity if on mobile, or Google on desktop
    let filteredVoices = voices.filter(v => {
        const lang = v.lang.toLowerCase();
        // Allow all English voices
        return lang.startsWith('en');
    });

    // If desktop, prioritize Google
    if (!isMobile) {
        const googleVoices = filteredVoices.filter(v => v.name.toLowerCase().includes('google'));
        if (googleVoices.length > 0) {
            filteredVoices = googleVoices;
        }
    }

    // Sort: UK then US then others
    filteredVoices.sort((a, b) => {
        const aIsUK = a.lang.toLowerCase().includes('gb') || a.lang.toLowerCase().includes('uk');
        const bIsUK = b.lang.toLowerCase().includes('gb') || b.lang.toLowerCase().includes('uk');
        if (aIsUK && !bIsUK) return -1;
        if (!aIsUK && bIsUK) return 1;
        return a.name.localeCompare(b.name);
    });

    // Add options
    filteredVoices.forEach(voice => {
        const option = document.createElement('option');
        option.value = voice.name;
        const isGoogle = voice.name.toLowerCase().includes('google');
        option.textContent = `${voice.name} (${voice.lang})${isGoogle ? ' 🎯' : ''}`;
        option.setAttribute('data-lang', voice.lang);
        voiceSelect.appendChild(option);
    });

    // Add mobile warning if needed
    if (isMobile) {
        const warning = document.createElement('option');
        warning.value = "";
        warning.textContent = "⚠️ Mobile: Voice selection varies";
        warning.disabled = true;
        voiceSelect.insertBefore(warning, voiceSelect.firstChild);
    }

    // Restore selection
    const savedVoice = localStorage.getItem('preferredVoice') ||
        (JSON.parse(localStorage.getItem('speechSettings') || '{}').voiceName);

    if (savedVoice) {
        // Check if saved voice exists in our list
        const exists = filteredVoices.some(v => v.name === savedVoice);
        if (exists) {
            voiceSelect.value = savedVoice;
        }
    }

    voiceSelect.onchange = function () {
        localStorage.setItem('preferredVoice', this.value);
        saveSpeechSettings();
        // Force update current utterance if speaking?
        // stopSpeech(); startSpeech(); // Optional
    };

    // Ensure we handle dynamic voice loading
    speechSynthesis.onvoiceschanged = populateVoiceSelect;
}

function getVoicePriority(voice) {
    if (voice.name.includes('Google')) return 3;
    if (voice.name.includes('Microsoft')) return 2;
    if (voice.name.includes('Samantha') || voice.name.includes('Karen') || voice.name.includes('Daniel') ||
        voice.name.includes('Moira') || voice.name.includes('Tessa') || voice.name.includes('Veena')) {
        return 1;
    }
    return 0;
}

function toggleSpeech() {
    if (!('speechSynthesis' in window)) {
        showNotification('Speech synthesis is not supported in your browser.', 'error');
        return;
    }

    if (!currentChapterId || !currentNovelId) {
        testSpeech();
        return;
    }

    if (speechSynthesis.speaking) {
        if (isPaused) {
            resumeSpeech();
        } else {
            pauseSpeech();
        }
    } else {
        startSpeech();
    }
}

function testSpeech() {
    // Check if a voice is selected
    const preferredVoice = localStorage.getItem('preferredVoice') ||
        (JSON.parse(localStorage.getItem('speechSettings') || '{}').voiceName);

    if (!preferredVoice) {
        showNotification('Please select a voice from speech settings before testing.', 'error');
        return;
    }

    const voices = speechSynthesis.getVoices();
    const selectedVoice = voices.find(v => v.name === preferredVoice);

    if (!selectedVoice) {
        showNotification('Selected voice not available. Please choose a voice from settings.', 'error');
        return;
    }

    const testUtterance = new SpeechSynthesisUtterance('Test speech synthesis');

    // Check if on mobile
    const isMobile = /Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

    if (isMobile) {
        // On mobile, use lang property
        testUtterance.lang = selectedVoice.lang;
        console.log('Mobile test: Using lang property:', selectedVoice.lang);
    } else {
        // On desktop, use voice property
        testUtterance.voice = selectedVoice;
    }

    testUtterance.onstart = function () {
        if (isMobile) {
            showNotification(`Testing with language: ${selectedVoice.lang} (${selectedVoice.name})`, 'success');
        } else {
            showNotification(`Testing with voice: ${selectedVoice.name}`, 'success');
        }
    };

    testUtterance.onerror = function (event) {
        showNotification('Speech test failed: ' + (event.error || 'Unknown error'), 'error');
    };

    try {
        speechSynthesis.speak(testUtterance);
    } catch (error) {
        showNotification('Test speech exception: ' + error.message, 'error');
    }
}

function startSpeech() {
    if (!currentChapterId || !currentNovelId) return;

    // Refresh voices synchronously if possible
    if (voices.length === 0) {
        voices = speechSynthesis.getVoices();
    }

    if (voices.length === 0) {
        showNotification("Voices not loaded yet. Please wait...", "warning");
        // Try to load them for next time
        waitForVoices();
        return;
    }

    const novel = novels.find(n => n.id === currentNovelId);
    if (!novel) return;

    const chapter = novel.chapters.find(c => c.id === currentChapterId);
    if (!chapter || !chapter.content) return;

    // Cancel any existing speech
    if (speechSynthesis.speaking) {
        speechSynthesis.cancel();
    }

    // Clear any existing workaround interval
    if (chromeWorkaroundInterval) {
        clearInterval(chromeWorkaroundInterval);
        chromeWorkaroundInterval = null;
    }

    // Reset state
    isPaused = false;
    currentParagraphIndex = 0;
    isSpeechActive = true;

    // Split content into paragraphs - USE DOM ELEMENTS
    // We need DOM elements for scrolling and highlighting logic in speakCurrentParagraph
    const paragraphElements = document.querySelectorAll('#readingText p');
    if (paragraphElements.length > 0) {
        speechParagraphs = Array.from(paragraphElements);
    } else {
        // Fallback if not rendered yet (shouldn't happen in reading view)
        console.warn("DOM paragraphs not found, finding via text split (scrolling wont work)");
        // This would break scrollIntoView so we really want elements
        // Let's force a re-render or just accept limitations if fallback hit
        speechParagraphs = chapter.content.split(/\n\s*\n/).filter(p => p.trim());
    }

    console.log('Total paragraphs:', speechParagraphs.length);

    if (speechParagraphs.length === 0) return;

    // Start Chrome workaround
    chromeWorkaroundInterval = setInterval(() => {
        if (speechSynthesis.speaking && !isPaused) {
            console.log('Chrome workaround: periodic resume');
            speechSynthesis.resume();
        }
    }, 10000); // Every 10 seconds

    // Start speaking from the first paragraph
    speakCurrentParagraph();
}

// Old speakCurrentParagraph removed


function togglePauseResume() {
    console.log('=== TOGGLE PAUSE/RESUME ===');
    console.log('isSpeechActive:', isSpeechActive);
    console.log('speechSynthesis.speaking:', speechSynthesis.speaking);
    console.log('speechSynthesis.paused:', speechSynthesis.paused);
    console.log('isPaused state:', isPaused);
    console.log('currentParagraphIndex:', currentParagraphIndex);

    if (!isSpeechActive) {
        console.log('NOT ACTIVE - ignoring toggle');
        return;
    }

    const pauseButton = document.getElementById('pauseButton');
    console.log('Pause button found:', !!pauseButton);

    if (isPaused) {
        // Resume speech
        console.log('Attempting to resume...');
        speechSynthesis.resume();
        isPaused = false;
        if (pauseButton) pauseButton.innerHTML = '<i class="fas fa-pause"></i>';
        console.log('Speech resumed at paragraph', currentParagraphIndex + 1);
    } else {
        // Pause speech
        console.log('Attempting to pause...');
        speechSynthesis.pause();
        isPaused = true;
        if (pauseButton) pauseButton.innerHTML = '<i class="fas fa-play"></i>';
        console.log('Speech paused at paragraph', currentParagraphIndex + 1);
    }

    // Check state after action
    setTimeout(() => {
        console.log('State after toggle:');
        console.log('speechSynthesis.speaking:', speechSynthesis.speaking);
        console.log('speechSynthesis.paused:', speechSynthesis.paused);
        console.log('isPaused state:', isPaused);
    }, 100);
}

function pauseSpeech() {
    if (speechSynthesis.speaking && !isPaused) {
        speechSynthesis.pause();
        isPaused = true;
        const pauseButton = document.getElementById('pauseButton');
        if (pauseButton) pauseButton.innerHTML = '<i class="fas fa-play"></i>';
        console.log('Speech paused at paragraph', currentParagraphIndex + 1);
    }
}

function resumeSpeech() {
    if (isPaused) {
        speechSynthesis.resume();
        isPaused = false;
        const pauseButton = document.getElementById('pauseButton');
        if (pauseButton) pauseButton.innerHTML = '<i class="fas fa-pause"></i>';
        console.log('Speech resumed at paragraph', currentParagraphIndex + 1);
    }
}

function stopSpeech() {
    console.log('=== STOP SPEECH ===');

    // Clear Chrome workaround interval
    if (chromeWorkaroundInterval) {
        clearInterval(chromeWorkaroundInterval);
        chromeWorkaroundInterval = null;
        console.log('Chrome workaround interval cleared');
    }

    speechSynthesis.cancel();
    currentUtterance = null;
    isPaused = false;
    speechParagraphs = [];
    currentParagraphIndex = 0;
    isSpeechActive = false;
    updateSpeechButtons(false);
    document.getElementById('chapterContent').classList.remove('speaking');

    // Reset pause button icon
    const pauseButton = document.getElementById('pauseButton');
    if (pauseButton) pauseButton.innerHTML = '<i class="fas fa-pause"></i>';

    // Remove all highlights
    document.querySelectorAll('.paragraph-highlight').forEach(el => {
        el.classList.remove('paragraph-highlight');
    });
}

function updateSpeechButtons(speaking) {
    const playButton = document.getElementById('playButton');
    const ttsControls = document.getElementById('ttsControls');

    if (speaking) {
        if (isPaused) {
            if (playButton) {
                playButton.innerHTML = '<i class="fas fa-play"></i><span>Resume</span>';
                playButton.classList.remove('play');
                playButton.classList.add('pause');
            }
        } else {
            if (playButton) {
                playButton.innerHTML = '<i class="fas fa-pause"></i><span>Pause</span>';
                playButton.classList.remove('play');
                playButton.classList.add('pause');
            }
        }
    } else {
        if (playButton) {
            playButton.innerHTML = '<i class="fas fa-play"></i><span>Listen</span>';
            playButton.classList.remove('pause');
            playButton.classList.add('play');
        }
    }

    // Show/hide TTS controls based on reading mode
    if (document.getElementById('readingView').style.display !== 'none') {
        if (ttsControls) ttsControls.style.display = 'block';
        // Also update popup if we are in reading mode
        updatePopupValues();
    } else {
        if (ttsControls) ttsControls.style.display = 'none';
    }
}

function updateSpeechRate(value) {
    const rateValue = document.getElementById('rateValue');
    if (rateValue) rateValue.textContent = value + 'x';

    // Save settings
    saveSpeechSettings();

    // Restart speech if active
    if (speechSynthesis.speaking) {
        const wasPaused = speechSynthesis.paused;
        const currentText = currentUtterance ? currentUtterance.text : '';

        stopSpeech();

        if (currentText) {
            currentUtterance = new SpeechSynthesisUtterance(currentText);
            currentUtterance.rate = parseFloat(value);

            const voiceSelect = document.getElementById('ttsVoiceSelect');
            if (voiceSelect && voiceSelect.value) {
                // Get fresh voices and find the selected voice
                const freshVoices = speechSynthesis.getVoices();
                const selectedVoice = freshVoices.find(v => v.name === voiceSelect.value);
                if (selectedVoice) {
                    currentUtterance.voice = selectedVoice;
                }
            }

            const speechPitch = document.getElementById('speechPitch');
            if (speechPitch) {
                currentUtterance.pitch = parseFloat(speechPitch.value);
            }

            currentUtterance.onstart = function () {
                updateSpeechButtons(true);
                document.getElementById('chapterContent').classList.add('speaking');
            };

            currentUtterance.onend = function () {
                updateSpeechButtons(false);
                document.getElementById('chapterContent').classList.remove('speaking');
                currentUtterance = null;
            };

            speechSynthesis.speak(currentUtterance);

            if (wasPaused) {
                setTimeout(() => pauseSpeech(), 100);
            }
        }
    }
}

function updateSpeechPitch(value) {
    const pitchValue = document.getElementById('pitchValue');
    if (pitchValue) pitchValue.textContent = value;

    // Save settings
    saveSpeechSettings();

    // Restart speech if active
    if (speechSynthesis.speaking) {
        const wasPaused = speechSynthesis.paused;
        const currentText = currentUtterance ? currentUtterance.text : '';

        stopSpeech();

        if (currentText) {
            currentUtterance = new SpeechSynthesisUtterance(currentText);
            currentUtterance.pitch = parseFloat(value);

            const voiceSelect = document.getElementById('ttsVoiceSelect');
            if (voiceSelect && voiceSelect.value) {
                // Get fresh voices and find the selected voice
                const freshVoices = speechSynthesis.getVoices();
                const selectedVoice = freshVoices.find(v => v.name === voiceSelect.value);
                if (selectedVoice) {
                    currentUtterance.voice = selectedVoice;
                }
            }

            const speechRate = document.getElementById('speechRate');
            if (speechRate) {
                currentUtterance.rate = parseFloat(speechRate.value);
            }

            currentUtterance.onstart = function () {
                updateSpeechButtons(true);
                document.getElementById('chapterContent').classList.add('speaking');
            };

            currentUtterance.onend = function () {
                updateSpeechButtons(false);
                document.getElementById('chapterContent').classList.remove('speaking');
                currentUtterance = null;
            };

            speechSynthesis.speak(currentUtterance);

            if (wasPaused) {
                setTimeout(() => pauseSpeech(), 100);
            }
        }
    }
}

function showSpeechSettings() {
    const modal = document.getElementById('speechSettingsModal');
    modal.classList.remove('hidden');

    // Trigger animation by adding a small delay
    setTimeout(() => {
        modal.classList.remove('translate-y-full');
    }, 10);

    // Populate voices if not already done
    if (document.getElementById('ttsVoiceSelect').innerHTML === '') {
        populateVoiceSelect();
    }
}

function closeSpeechSettings() {
    const modal = document.getElementById('speechSettingsModal');
    modal.classList.add('translate-y-full');

    // Wait for animation to complete before hiding
    setTimeout(() => {
        modal.classList.add('hidden');
    }, 300);
}

function resetToNaturalSettings() {
    // Set natural speech parameters
    const naturalRate = 0.9;
    const naturalPitch = 1.0;

    // Update speech rate
    const slider = document.getElementById('ttsSpeedSlider');
    const display = document.getElementById('ttsSpeedDisplay');
    const speechRate = document.getElementById('speechRate'); // Hidden or old input fallback

    if (slider && speechRate) {
        slider.value = speechRate.value;
        if (display) display.textContent = speechRate.value;
    } if (pitchValue) pitchValue.textContent = naturalPitch.toFixed(1);

    // Try to select a natural voice
    const voices = speechSynthesis.getVoices();
    const voiceSelect = document.getElementById('ttsVoiceSelect');

    // Find best voice (Google or Microsoft)
    let bestVoiceName = null;
    for (let i = 0; i < voices.length; i++) {
        if (voices[i].name.includes('Google') && voices[i].lang.includes('en')) {
            bestVoiceName = voices[i].name;
            break;
        }
    }

    if (voiceSelect && bestVoiceName) {
        voiceSelect.value = bestVoiceName;
        localStorage.setItem('preferredVoice', bestVoiceName);
    }

    // Save settings
    saveSpeechSettings();

    showNotification('Applied natural voice settings!', 'success');
}


function speakCurrentParagraph() {
    if (!currentChapterId || currentParagraphIndex >= speechParagraphs.length) {
        stopSpeech();
        return;
    }

    const p = speechParagraphs[currentParagraphIndex];

    // Scroll into view
    p.scrollIntoView({ behavior: 'smooth', block: 'center' });

    // Highlight
    document.querySelectorAll('.paragraph-highlight').forEach(el => el.classList.remove('paragraph-highlight'));
    p.classList.add('paragraph-highlight');

    const text = p.innerText;
    if (!text.trim()) {
        currentParagraphIndex++;
        speakCurrentParagraph();
        return;
    }

    speakStandard(text);
}

function speakStandard(text) {
    currentUtterance = new SpeechSynthesisUtterance(text);

    // Ensure voices are available
    if (voices.length === 0) {
        voices = speechSynthesis.getVoices();
    }

    // Mobile Detection
    const isMobile = /Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
    const voiceSelect = document.getElementById('ttsVoiceSelect');

    if (voiceSelect && voiceSelect.value) {
        if (isMobile) {
            // Mobile: Try finding by name, then fallback to lang
            const selectedVoice = voices.find(v => v.name === voiceSelect.value);
            if (selectedVoice) {
                // Some mobile browsers need lang set explicitly
                currentUtterance.lang = selectedVoice.lang;
                // Try setting voice object too, but lang is critical
                currentUtterance.voice = selectedVoice;
            } else {
                // Fallback: assume voiceSelect.value might have lang info or just default
            }
        } else {
            // Desktop: Standard behavior
            const selectedVoice = voices.find(v => v.name === voiceSelect.value);
            if (selectedVoice) currentUtterance.voice = selectedVoice;
        }
    }

    // Settings
    const speechRate = document.getElementById('ttsSpeedSlider');
    if (speechRate) {
        currentUtterance.rate = parseFloat(speechRate.value);
    } else {
        // Fallback or default
        currentUtterance.rate = 1.0;
    }

    // Event Handlers
    currentUtterance.onend = function () {
        if (isSpeechActive) {
            currentParagraphIndex++;
            speakCurrentParagraph();
        }
    };

    currentUtterance.onerror = function (event) {
        if (event.error === 'interrupted' || event.error === 'canceled') return;
        console.error('Speech synthesis error:', event);
        isSpeechActive = false;
        updateSpeechButtons(false);
    };

    try {
        speechSynthesis.speak(currentUtterance);
    } catch (e) {
        console.error("Playback failed:", e);
        showNotification("Playback failed: " + e.message, 'error');
        isSpeechActive = false;
        updateSpeechButtons(false);
    }
}

// Update stopSpeech
function stopSpeech() {
    isSpeechActive = false;
    isPaused = false;

    if (speechSynthesis.speaking) {
        speechSynthesis.cancel();
    }

    if (chromeWorkaroundInterval) {
        clearInterval(chromeWorkaroundInterval);
        chromeWorkaroundInterval = null;
    }

    document.querySelectorAll('.paragraph-highlight').forEach(el => el.classList.remove('paragraph-highlight'));
    updateSpeechButtons(false);
}

// ... showNotification helper is at bottom ...


// Update word count display
function updateWordCount() {
    const content = document.getElementById('chapterContent')?.value || '';
    const wordCount = countWords(content);
    const charCount = content.length;
    const wordCountElement = document.getElementById('wordCount');
    if (wordCountElement) {
        wordCountElement.textContent = `${wordCount} words • ${charCount} characters`;
    }
}

// Export chapter as text file
function exportChapter() {
    if (!currentChapterId || !currentNovelId) return;

    const novel = novels.find(n => n.id === currentNovelId);
    if (!novel) return;

    const chapter = novel.chapters.find(c => c.id === currentChapterId);
    if (!chapter) return;

    // Create content with title
    let content = `${novel.title}\n${chapter.title}\n\n`;
    content += `${'='.repeat(50)}\n\n`;
    content += chapter.content;
    content += `\n\n---\n`;
    content += `Created: ${new Date(chapter.createdAt).toLocaleString()}\n`;
    content += `Last Updated: ${new Date(chapter.updatedAt).toLocaleString()}`;

    // Create blob and download
    const blob = new Blob([content], { type: 'text/plain' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${novel.title.replace(/[^a-z0-9]/gi, '_')}_${chapter.title.replace(/[^a-z0-9]/gi, '_')}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);

    showNotification('Chapter exported successfully!', 'success');
}

// Keyboard shortcuts
document.addEventListener('keydown', function (e) {
    // Ctrl/Cmd + S to save
    if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        if (currentChapterId) {
            saveChapter();
        }
    }

    // Ctrl/Cmd + N for new chapter
    if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
        e.preventDefault();
        if (currentNovelId) {
            addNewChapter();
        } else {
            addNewNovel();
        }
    }

    // Space bar to toggle speech (when not typing)
    if (e.key === ' ' && e.target.tagName !== 'TEXTAREA' && e.target.tagName !== 'INPUT') {
        e.preventDefault();
        toggleSpeech();
    }

    // Escape to go back
    if (e.key === 'Escape') {
        goBack();
    }
});

// View management
function showView(viewName) {
    currentView = viewName;
    saveAppState();

    // Hide all views first
    document.getElementById('novelsView').style.display = 'none';
    document.getElementById('chaptersView').style.display = 'none';
    document.getElementById('editorView').style.display = 'none';
    document.getElementById('readingView').style.display = 'none';

    // Reset specific view states
    document.getElementById('readingView').classList.remove('show-bars', 'show-settings');

    // Show header generally
    document.querySelector('header').style.display = 'block';

    // Manage Header Actions Visibility
    const libraryActions = document.getElementById('libraryActions');
    const backBtn = document.getElementById('backBtn');

    if (viewName === 'novels') {
        document.getElementById('novelsView').style.display = 'block';
        document.getElementById('pageTitle').textContent = 'My Novels';
        if (backBtn) backBtn.style.display = 'none';
        if (libraryActions) libraryActions.style.display = 'flex';
    } else if (viewName === 'chapters') {
        document.getElementById('chaptersView').style.display = 'block';
        const novel = novels.find(n => n.id === currentNovelId);
        document.getElementById('pageTitle').textContent = novel ? novel.title : 'Chapters';
        if (backBtn) backBtn.style.display = 'block';
        if (libraryActions) libraryActions.style.display = 'none';
        renderChapterList();
    } else if (viewName === 'editor') {
        document.getElementById('editorView').style.display = 'block';
        document.getElementById('pageTitle').textContent = currentChapterId ? 'Edit Chapter' : 'New Chapter';
        if (backBtn) backBtn.style.display = 'block';
        if (libraryActions) libraryActions.style.display = 'none';
    } else if (viewName === 'reading') {
        document.getElementById('readingView').style.display = 'block';
        document.querySelector('header').style.display = 'none'; // Hide main header in reading mode
    }
}

function goBack() {
    if (viewStack.length > 1) {
        viewStack.pop();
        showView(viewStack[viewStack.length - 1]);
    }
}

function showMobileMenu() {
    // For now, just go back to novels
    showView('novels');
}

// Import functionality
let selectedFile = null;
let parsedChapters = [];

function showImportModal() {
    const modal = document.getElementById('importModal');
    modal.classList.remove('hidden');

    const modalContent = document.getElementById('importModalContent');
    modal.classList.remove('hidden');

    // Trigger animation by adding a small delay
    setTimeout(() => {
        if (modalContent) modalContent.classList.remove('translate-y-full');
    }, 10);

    // Populate novel select
    const novelSelect = document.getElementById('importNovelSelect');
    novelSelect.innerHTML = '<option value="">Create new novel...</option>' +
        novels.map(novel => `<option value="${novel.id}">${novel.title}</option>`).join('');

    // If we're in a novel (chapters view), pre-select that novel
    if (currentNovelId) {
        novelSelect.value = currentNovelId;
        handleNovelSelect(); // Hide the new novel section
    }

    // Reset form
    document.getElementById('fileInput').value = '';
    document.getElementById('fileName').textContent = '';
    document.getElementById('newNovelTitle').value = '';
    document.getElementById('fileInfo').classList.add('hidden');
    document.getElementById('previewSection').classList.add('hidden');
    document.getElementById('importButton').disabled = true;
    selectedFile = null;
    parsedChapters = [];
}

function closeImportModal() {
    const modal = document.getElementById('importModal');
    const modalContent = document.getElementById('importModalContent');

    if (modalContent) modalContent.classList.add('translate-y-full');

    // Wait for animation to complete before hiding
    setTimeout(() => {
        modal.classList.add('hidden');
    }, 300);
}

function handleNovelSelect() {
    const novelSelect = document.getElementById('importNovelSelect');
    const newNovelSection = document.getElementById('newNovelSection');

    if (parseInt(novelSelect.value) === 0) {
        newNovelSection.style.display = 'block';
    } else {
        newNovelSection.style.display = 'none';
    }
}

function handleFileSelect(event) {
    const file = event.target.files[0];
    if (!file) return;

    const fileName = file.name.toLowerCase();
    const validExtensions = ['.docx', '.md', '.txt'];

    if (!validExtensions.some(ext => fileName.endsWith(ext))) {
        showNotification('Please select a .docx, .md, or .txt file', 'error');
        return;
    }

    selectedFile = file;
    document.getElementById('fileName').textContent = file.name;
    document.getElementById('fileInfo').classList.remove('hidden');

    // Parse the file
    parseFile(file);
}

async function parseFile(file) {
    const fileName = file.name.toLowerCase();

    try {
        if (fileName.endsWith('.docx')) {
            await parseDocxFile(file);
        } else if (fileName.endsWith('.md')) {
            await parseMarkdownFile(file);
        } else if (fileName.endsWith('.txt')) {
            await parseTextFile(file);
        }

        // Show preview
        showPreview();
        document.getElementById('importButton').disabled = false;

    } catch (error) {
        console.error('Error parsing file:', error);
        showNotification('Error parsing file: ' + error.message, 'error');
        document.getElementById('importButton').disabled = true;
    }
}

async function parseDocxFile(file) {
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer });
    const text = result.value;

    parsedChapters = splitTextIntoChapters(text);
}

async function parseMarkdownFile(file) {
    const text = await file.text();

    // Treat entire file as single chapter per user request
    let title = file.name.replace(/\.[^/.]+$/, '');

    // Optional: Try to get a better title from the first line if it looks like a header
    // We look for the first non-empty line
    const lines = text.split('\n');
    for (let line of lines) {
        line = line.trim();
        if (line) {
            // Check if it's a markdown header
            const headerMatch = line.match(/^#+\s+(.+)$/);
            if (headerMatch) {
                title = headerMatch[1];
            } else {
                // Not a header, but maybe a title line? 
                // Just use file name if first line isn't an explicit header 
                // or maybe use the line itself if short enough? 
                // Let's stick to file name unless explicit header found for safety
                if (line.length < 100) {
                    // title = line; // Could be enabled if desired
                }
            }
            break;
        }
    }

    parsedChapters = [{
        title: title,
        content: text.trim()
    }];
}

async function parseTextFile(file) {
    const text = await file.text();
    parsedChapters = splitTextIntoChapters(text);
}

function splitTextIntoChapters(text) {
    // First check if the text has explicit chapter markers
    // Only look for explicit "Chapter" or "CHAPTER" followed by numbers
    const hasExplicitChapters = /(?:^|\n)(?:Chapter|CHAPTER)\s+\d+/gi.test(text);

    if (hasExplicitChapters) {
        // Try different chapter patterns - only look for numbered chapters
        const patterns = [
            /(?:^|\n)(?:Chapter|CHAPTER)\s+(\d+)/gi,
            /(?:^|\n)(?:Chapter|CHAPTER)\s+([^:\n]+?\d)/gi
        ];

        let chapters = [];

        for (const pattern of patterns) {
            const matches = [...text.matchAll(pattern)];
            if (matches.length > 1) {
                // Found chapters, split by matches
                for (let i = 0; i < matches.length; i++) {
                    const match = matches[i];
                    const startIndex = match.index;
                    const endIndex = i < matches.length - 1 ? matches[i + 1].index : text.length;

                    const chapterText = text.substring(startIndex, endIndex).trim();
                    const titleMatch = chapterText.match(/^(.+?)(?:\n|$)/);
                    const title = titleMatch ? titleMatch[1].replace(/^(Chapter|CHAPTER)\s+/, '').trim() : `Chapter ${i + 1}`;
                    const content = chapterText.replace(/^(.+?)(?:\n|$)/, '').trim();

                    chapters.push({ title, content });
                }
                break;
            }
        }

        if (chapters.length > 0) return chapters;
    }

    // If no explicit chapters found, treat as a single chapter
    // Split by paragraphs to find a good title
    const paragraphs = text.split(/\n\s*\n/).filter(p => p.trim());
    let title = 'Chapter 1';

    // Try to find a good title from the first paragraph
    if (paragraphs.length > 0) {
        const firstParagraph = paragraphs[0].trim();
        // If first paragraph is short, use it as title
        if (firstParagraph.length < 100 && !firstParagraph.endsWith('.')) {
            title = firstParagraph;
        } else {
            // Use first sentence as title
            const firstSentence = firstParagraph.split(/[.!?]/)[0];
            if (firstSentence && firstSentence.length < 100) {
                title = firstSentence;
            }
        }
    }

    return [{
        title: title,
        content: text.trim()
    }];
}

function showPreview() {
    const chapterCount = document.getElementById('previewChapterCount');
    const wordCount = document.getElementById('previewWordCount');
    const previewSection = document.getElementById('previewSection');

    // Calculate total words
    const totalWords = parsedChapters.reduce((acc, chap) => acc + countWords(chap.content), 0);

    if (chapterCount) chapterCount.textContent = parsedChapters.length;
    if (wordCount) wordCount.textContent = totalWords.toLocaleString();

    if (previewSection) previewSection.classList.remove('hidden');

    // Enable the import button
    const importBtn = document.getElementById('importButton');
    if (importBtn) importBtn.disabled = false;
}

function importChapters() {
    if (!selectedFile || parsedChapters.length === 0) return;

    const novelSelect = document.getElementById('importNovelSelect');
    const newNovelTitle = document.getElementById('newNovelTitle').value;
    let novelId = parseInt(novelSelect.value);

    // Create new novel if needed
    if (!novelId) {
        if (!newNovelTitle.trim()) {
            showNotification('Please enter a novel title', 'error');
            return;
        }

        const newNovel = {
            id: Date.now(),
            title: newNovelTitle.trim(),
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            chapters: []
        };

        novels.unshift(newNovel);
        novelId = newNovel.id;
    }

    // Add chapters to novel
    const novel = novels.find(n => n.id === novelId);
    if (!novel) return;

    parsedChapters.forEach(chapter => {
        novel.chapters.push({
            id: Date.now() + Math.random(),
            title: chapter.title,
            content: chapter.content,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        });
    });

    novel.updatedAt = new Date().toISOString();
    saveNovelsToStorage();

    // Update UI
    renderNovelList();
    selectNovel(novelId);
    closeImportModal();

    showNotification(`Successfully imported ${parsedChapters.length} chapter${parsedChapters.length !== 1 ? 's' : ''}!`, 'success');
}

// Utility functions
function countWords(text) {
    return text.trim().split(/\s+/).filter(word => word.length > 0).length;
}

function formatDate(dateString) {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
    });
}

function previousChapter() {
    if (!currentNovelId || !currentChapterId) return;

    const novel = novels.find(n => n.id === currentNovelId);
    if (!novel) return;

    const currentIndex = novel.chapters.findIndex(c => c.id === currentChapterId);
    if (currentIndex > 0) {
        const prevChapter = novel.chapters[currentIndex - 1];
        selectChapter(prevChapter.id);
        closeReadingPopup();
    } else {
        showNotification('This is the first chapter', 'info');
    }
}

function nextChapter() {
    if (!currentNovelId || !currentChapterId) return;

    const novel = novels.find(n => n.id === currentNovelId);
    if (!novel) return;

    const currentIndex = novel.chapters.findIndex(c => c.id === currentChapterId);
    if (currentIndex < novel.chapters.length - 1) {
        const nextChapter = novel.chapters[currentIndex + 1];
        selectChapter(nextChapter.id);
        closeReadingPopup();
    } else {
        showNotification('This is the last chapter', 'info');
    }
}

function goToHome() {
    stopSpeech();
    exitReadingMode();
    closeReadingPopup();
    showView('novels');
}

// Popup functions
function showReadingPopup() {
    const popup = document.getElementById('readingPopup');
    const overlay = document.getElementById('popupOverlay');

    if (!popup || !overlay) {
        console.error('Popup elements not found!');
        return;
    }

    populateVoiceSelect();
    popup.classList.remove('hidden');
    overlay.classList.remove('hidden');
    updatePopupValues();
}

function closeReadingPopup() {
    const popup = document.getElementById('readingPopup');
    const overlay = document.getElementById('popupOverlay');

    if (popup && overlay) {
        popup.classList.add('hidden');
        overlay.classList.add('hidden');
    }
}



function updatePopupValues() {
    // Update voice selection
    const preferredVoice = localStorage.getItem('preferredVoice') ||
        (JSON.parse(localStorage.getItem('speechSettings') || '{}').voiceName);
    const voiceSelect = document.getElementById('ttsVoiceSelect');
    if (voiceSelect && preferredVoice) {
        voiceSelect.value = preferredVoice;
    }

    // Update speed
    const speedSelect = document.getElementById('ttsSpeedSelect');
    const speechRate = document.getElementById('speechRate');
    if (speedSelect && speechRate) {
        speedSelect.value = speechRate.value;
    }

    // Update buttons
    const playBtn = document.getElementById('ttsPlayBtn');
    if (playBtn) {
        if (speechSynthesis.speaking && !isPaused) {
            playBtn.innerHTML = '<i class="fas fa-pause"></i>';
        } else {
            playBtn.innerHTML = '<i class="fas fa-play"></i>';
        }
    }
}

function updateVoiceFromReader(voiceName) {
    if (voiceName) {
        localStorage.setItem('preferredVoice', voiceName);
        saveSpeechSettings();

        // Restart speech if active
        // if (speechSynthesis.speaking) ... (Optional behavior)
    }
}

function updateSpeed(rate) {
    // Update displays
    const display = document.getElementById('ttsSpeedDisplay');
    const slider = document.getElementById('ttsSpeedSlider');

    if (display) display.textContent = rate;
    if (slider) slider.value = rate;

    // Update speech engine
    if (window.speechUtterance) {
        window.speechUtterance.rate = parseFloat(rate);
    }

    // Save setting
    saveSpeechSettings();

    // Restart speech to apply speed change effectively
    if (speechSynthesis.speaking) {
        // We don't want to fully stop, but we might need to pause/resume or re-speak specific chunk
        // For a simple implementation, we can let the user pause/play or just update the next utterance.
        // However, many users expect instant feedback.
        // Let's try to cancel and resume from current position if we had granular tracking,
        // but since we don't track exact word index easily across browsers without complexity,
        // we will just update the utterance object which affects NEXT chunk in some browsers,
        // OR we force a restart of the current node if possible.

        // Reliable cross-browser way: cancel and speak again
        const wasPaused = isPaused;
        speechSynthesis.cancel();
        if (!wasPaused) {
            speakText();
        }
    }
}
