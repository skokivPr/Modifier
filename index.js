const SETTINGS_KEY = 'advancedTextEditorSettings';
const NOTES_KEY = 'advancedTextEditorNotes';

// --- DOM Element References ---
const wrapLengthInput = document.getElementById('wrapLengthInput');
const importNotesInput = document.getElementById('importNotesInput');
const savedNotesContainer = document.getElementById('saved-notes-container');
const languageSelector = document.getElementById('language-selector');
const themeToggle = document.getElementById('theme-toggle');
const lineNumbersToggle = document.getElementById('line-numbers-toggle');
const formatButton = document.getElementById('format-button');
const editorContainer = document.getElementById('editor-container');

// --- Monaco Editor Variables ---
let monacoEditor = null;
let currentLanguage = 'plaintext';
let monacoTheme = 'vs-dark'; // vs-light or vs-dark
let lineNumbersEnabled = true;

// Monaco Editor Settings
let monacoSettings = {
    appTheme: 'dark', // Application theme
    theme: 'vs-dark',
    fontSize: 14,
    fontFamily: 'JetBrains Mono, Fira Code, Source Code Pro, IBM Plex Mono, Inconsolata, monospace',
    lineHeight: 1.5,
    minimap: false,
    wordWrap: 'on',
    lineNumbers: 'on',
    matchBrackets: 'always',
    renderLineHighlight: 'all',
    folding: true,
    tabSize: 4,
    insertSpaces: true,
    autoIndent: 'advanced',
    smoothScrolling: true,
    scrollBeyondLastLine: false,
    scrollSensitivity: 3,
    automaticLayout: true,
    fontSize: 14,
    fontFamily: 'JetBrains Mono, Fira Code, Source Code Pro, IBM Plex Mono, Inconsolata, monospace',
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    renderLineHighlight: 'all',
    // Advanced editor options
    formatOnPaste: true,
    cursorBlinking: 'smooth',
    cursorStyle: 'line',
    renderWhitespace: 'all',
    linkedEditing: true,
    scrollBeyondLastLine: true,
    semanticHighlighting: {
        enabled: true
    },
    wordWrap: 'on',
    wordWrapColumn: 80,
    wordWrapBreakAfterCharacters: 'all',

};

// --- Podstawowe Funkcje Edytora ---

function applyTransform(transformType) {
    const originalText = monacoEditor ? monacoEditor.getValue() : '';
    let transformedText = originalText;
    try {
        switch (transformType) {
            case 'uppercase': transformedText = originalText.toUpperCase(); break;
            case 'lowercase': transformedText = originalText.toLowerCase(); break;
            case 'capitalize': transformedText = originalText.toLowerCase().split(' ').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' '); break;
            case 'reverse': transformedText = originalText.split('').reverse().join(''); break;
            case 'sort': transformedText = originalText.split('\n').sort((a, b) => a.localeCompare(b)).join('\n'); break;
            case 'sortReverse': transformedText = originalText.split('\n').sort((a, b) => b.localeCompare(a)).join('\n'); break;
            case 'removeDuplicates': transformedText = [...new Set(originalText.split('\n'))].join('\n'); break;
            case 'removeEmpty': transformedText = originalText.split('\n').filter(line => line.trim() !== '').join('\n'); break;
            case 'trim': transformedText = originalText.split('\n').map(line => line.trim()).join('\n'); break;
            case 'addNumbers': transformedText = originalText.split('\n').map((line, index) => `${index + 1}. ${line}`).join('\n'); break;
            case 'wrapText':
                const wrapLength = parseInt(wrapLengthInput.value, 10) || 80;
                const regex = new RegExp(`.{1,${wrapLength}}`, 'g');
                transformedText = originalText.replace(/\n/g, ' ').match(regex)?.join('\n') || originalText;
                break;
            case 'encode': transformedText = encodeURIComponent(originalText); break;
            case 'decode': transformedText = decodeURIComponent(originalText); break;
        }
        if (monacoEditor) {
            monacoEditor.setValue(transformedText);
        }
        showNotification('Tekst został pomyślnie przekształcony!', 'success');
    } catch (error) {
        console.error("Transform Error:", error);
        showNotification('Wystąpił błąd podczas transformacji.', 'error');
    }
}

function copyToClipboard() {
    const text = monacoEditor ? monacoEditor.getValue() : '';
    if (!text) {
        showNotification('Brak tekstu do skopiowania.', 'warning');
        return;
    }
    // Use execCommand as a fallback for iframe environments
    try {
        const textArea = document.createElement("textarea");
        textArea.value = text;
        textArea.style.position = "fixed";
        textArea.style.left = "-9999px";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
        showNotification('Skopiowano do schowka!', 'success');
    } catch (err) {
        console.error('Clipboard error:', err);
        showNotification('Kopiowanie nie powiodło się.', 'error');
    }
}

function clearText() {
    if (monacoEditor) {
        monacoEditor.setValue('');

        // Clear auto-saved content as well
        try {
            localStorage.removeItem('monaco_editor_autosave');
        } catch (error) {
            console.error('Failed to clear auto-save:', error);
        }
    }
    showNotification('Edytor został wyczyszczony.');
}

// Auto-save variables
let autoSaveTimeout = null;
const AUTO_SAVE_DELAY = 2000; // 2 seconds delay after user stops typing

// Bracket guides state - 3 states like VS Code
let bracketGuidesState = 'true'; // 'active', 'true', 'false' - default: true (all guides)

function setupAutoSave() {
    if (!monacoEditor) return;

    // Load saved content on startup
    loadAutoSavedContent();

    // Listen for content changes
    monacoEditor.onDidChangeModelContent(() => {
        // Clear previous timeout
        if (autoSaveTimeout) {
            clearTimeout(autoSaveTimeout);
        }

        // Set new timeout for auto-save
        autoSaveTimeout = setTimeout(() => {
            autoSaveContent();
        }, AUTO_SAVE_DELAY);
    });

    // Save on language change
    const originalChangeLanguage = changeLanguage;
    window.changeLanguage = function (language) {
        autoSaveContent(); // Save before changing language
        originalChangeLanguage(language);
    };

    // Save before page unload
    window.addEventListener('beforeunload', () => {
        autoSaveContent();
    });
}

function autoSaveContent() {
    if (!monacoEditor) return;

    const content = monacoEditor.getValue();

    // Don't save empty content or default placeholder
    if (!content || content.trim() === '' || content === 'Wpisz lub wklej tekst tutaj...') {
        return;
    }

    const editorData = {
        content: content,
        language: currentLanguage,
        timestamp: new Date().toISOString(),
        version: '1.0'
    };

    try {
        localStorage.setItem('monaco_editor_autosave', JSON.stringify(editorData));
        // Silent save - no notification to avoid spam
        console.log('Auto-saved to localStorage:', content.length, 'characters');
    } catch (error) {
        console.error('Auto-save failed:', error);
    }
}

function loadAutoSavedContent() {
    if (!monacoEditor) return;

    try {
        const savedData = localStorage.getItem('monaco_editor_autosave');

        if (savedData) {
            const editorData = JSON.parse(savedData);

            // Load content
            monacoEditor.setValue(editorData.content || '');

            // Change language if different
            if (editorData.language && editorData.language !== currentLanguage) {
                changeLanguage(editorData.language);

                // Update language selector
                const languageSelector = document.getElementById('language-selector');
                if (languageSelector) {
                    languageSelector.value = editorData.language;
                }
            }

            // Show restoration notification
            const saveDate = editorData.timestamp ? new Date(editorData.timestamp).toLocaleString() : 'nieznana';
            showNotification(`Przywrócono poprzednią sesję (${saveDate})`, 'info');
        }
    } catch (error) {
        console.error('Failed to load auto-saved content:', error);
    }
}

function toggleWrapInput() {
    wrapLengthInput.classList.toggle('hidden');
    if (!wrapLengthInput.classList.contains('hidden')) {
        wrapLengthInput.focus();
    }
}

wrapLengthInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
        applyTransform('wrapText');
        if (!wrapLengthInput.classList.contains('hidden')) {
            toggleWrapInput();
        }
    }
});

// --- Funkcje Pomocnicze UI ---

function showNotification(message, type = 'info', duration = 3000) {
    const notification = document.createElement('div');
    notification.classList.add('notification');
    notification.textContent = message;

    switch (type) {
        case 'success': notification.style.backgroundColor = '#2f855a'; break;
        case 'error': notification.style.backgroundColor = 'var(--kolor-danger)'; break;
        case 'warning': notification.style.backgroundColor = '#dd6b20'; break;
    }

    document.body.appendChild(notification);

    setTimeout(() => {
        notification.style.animation = 'slideOut 0.4s ease-in-out forwards';
        setTimeout(() => {
            if (document.body.contains(notification)) {
                document.body.removeChild(notification);
            }
        }, 400);
    }, duration);
}

function showConfirmationModal(message, onConfirm) {
    document.getElementById('confirmation-modal')?.remove();

    const modalOverlay = document.createElement('div');
    modalOverlay.id = 'confirmation-modal';
    modalOverlay.style.cssText = `
                position: fixed; top: 0; left: 0; width: 100%; height: 100%;
                background-color: rgba(0,0,0,0.6);
                display: flex; align-items: center; justify-content: center;
                z-index: 3000;
                backdrop-filter: blur(5px);
            `;

    const modalContent = document.createElement('div');
    modalContent.style.cssText = `
                background-color: var(--kolor-surface);
                padding: 2rem;
                border-radius: var(--border-radius);
                box-shadow: var(--box-shadow);
                width: 90%;
                max-width: 400px;
                text-align: center;
                border: 1px solid var(--kolor-border);
                animation: contextMenuAppear 0.2s ease-out;
            `;

    modalContent.innerHTML = `
                <p style="margin-bottom: 1.5rem; font-size: 1rem; color: var(--kolor-text); line-height: 1.5;">${message}</p>
                <div style="display: flex; justify-content: center; gap: 1rem;">
                    <button id="confirm-cancel-btn" class="toolbar-button">Anuluj</button>
                    <button id="confirm-ok-btn" class="toolbar-button clear-btn">Potwierdź</button>
                </div>
            `;

    modalOverlay.appendChild(modalContent);
    document.body.appendChild(modalOverlay);

    const closeModal = () => modalOverlay.remove();

    document.getElementById('confirm-ok-btn').addEventListener('click', () => {
        onConfirm();
        closeModal();
    });
    document.getElementById('confirm-cancel-btn').addEventListener('click', closeModal);
    modalOverlay.addEventListener('click', (e) => {
        if (e.target === modalOverlay) {
            closeModal();
        }
    });
}

function showInputModal(message, placeholder = '', onConfirm) {
    document.getElementById('input-modal')?.remove();

    const modalOverlay = document.createElement('div');
    modalOverlay.id = 'input-modal';
    modalOverlay.style.cssText = `
                position: fixed; top: 0; left: 0; width: 100%; height: 100%;
                background-color: rgba(0,0,0,0.6);
                display: flex; align-items: center; justify-content: center;
                z-index: 3000;
                backdrop-filter: blur(5px);
            `;

    const modalContent = document.createElement('div');
    modalContent.style.cssText = `
                background-color: var(--kolor-surface);
                padding: 2rem;
                border-radius: var(--border-radius);
                box-shadow: var(--box-shadow);
                width: 90%;
                max-width: 450px;
                text-align: center;
                border: 1px solid var(--kolor-border);
                animation: contextMenuAppear 0.2s ease-out;
            `;

    modalContent.innerHTML = `
                <div style="display: flex; align-items: center; justify-content: center; margin-bottom: 1rem;">
                    <i class="fa-solid fa-sticky-note" style="font-size: 1.5rem; color: var(--kolor-primary); margin-right: 0.5rem;"></i>
                    <h3 style="color: var(--kolor-text); margin: 0;">${message}</h3>
                </div>
                <input type="text" id="modal-input" placeholder="${placeholder}" style="
                    width: 100%;
                    padding: 0.75rem;
                    margin-bottom: 1.5rem;
                    border: 2px solid var(--kolor-border);
                    border-radius: var(--border-radius);
                    background-color: var(--kolor-background);
                    color: var(--kolor-text);
                    font-family: inherit;
                    font-size: 1rem;
                    outline: none;
                    transition: border-color var(--transition-speed);
                " />
                <div style="display: flex; justify-content: center; gap: 1rem;">
                    <button id="input-cancel-btn" class="toolbar-button">
                        <i class="fa-solid fa-times"></i> Anuluj
                    </button>
                    <button id="input-ok-btn" class="toolbar-button copy-btn">
                        <i class="fa-solid fa-check"></i> Zapisz
                    </button>
                </div>
            `;

    modalOverlay.appendChild(modalContent);
    document.body.appendChild(modalOverlay);

    const input = document.getElementById('modal-input');
    const closeModal = () => modalOverlay.remove();

    // Focus na input i zaznacz tekst jeśli jest
    setTimeout(() => {
        input.focus();
        if (input.value) input.select();
    }, 100);

    // Style focus dla input
    input.addEventListener('focus', () => {
        input.style.borderColor = 'var(--kolor-primary)';
        input.style.boxShadow = '0 0 0 3px var(--kolor-primary-hover)';
    });

    input.addEventListener('blur', () => {
        input.style.borderColor = 'var(--kolor-border)';
        input.style.boxShadow = 'none';
    });

    // Enter key submit
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            const value = input.value.trim();
            if (value) {
                onConfirm(value);
                closeModal();
            }
        }
        if (e.key === 'Escape') {
            closeModal();
        }
    });

    document.getElementById('input-ok-btn').addEventListener('click', () => {
        const value = input.value.trim();
        if (value) {
            onConfirm(value);
            closeModal();
        } else {
            input.focus();
            input.style.borderColor = 'var(--kolor-danger)';
            input.style.boxShadow = '0 0 0 3px rgba(229, 62, 62, 0.2)';
        }
    });

    document.getElementById('input-cancel-btn').addEventListener('click', closeModal);

    modalOverlay.addEventListener('click', (e) => {
        if (e.target === modalOverlay) {
            closeModal();
        }
    });
}

function makePanelDraggable(panel, closeFunction) {
    const header = panel.querySelector('.panel-header');
    const closeBtn = panel.querySelector('.close-panel-btn');
    if (!header) return;

    let isDragging = false,
        offsetX, offsetY;

    if (closeBtn) {
        closeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            closeFunction();
        });
    }

    header.addEventListener('mousedown', (e) => {
        if (e.target.classList.contains('close-panel-btn')) {
            return;
        }
        isDragging = true;
        offsetX = e.clientX - panel.offsetLeft;
        offsetY = e.clientY - panel.offsetTop;
        document.body.style.userSelect = 'none';
    });

    document.addEventListener('mousemove', (e) => {
        if (isDragging) {
            panel.style.left = `${e.clientX - offsetX}px`;
            panel.style.top = `${e.clientY - offsetY}px`;
        }
    });

    document.addEventListener('mouseup', () => {
        isDragging = false;
        document.body.style.userSelect = '';
    });
}

function createFloatingPanel(id, title, iconClass, contentHTML) {
    let panel = document.getElementById(id);
    if (panel) {
        panel.style.display = 'flex';
        return panel;
    }

    panel = document.createElement('div');
    panel.id = id;
    panel.classList.add('floating-panel');
    panel.style.top = `${Math.random() * 100 + 50}px`;
    panel.style.left = `${Math.random() * 100 + 50}px`;

    panel.innerHTML = `
                <div class="panel-header">
                    <span><i class="${iconClass}"></i> ${title}</span>
                    <button class="close-panel-btn">&times;</button>
                </div>
                <div class="panel-body">${contentHTML}</div>`;
    document.body.appendChild(panel);

    const closeThisPanel = () => panel.style.display = 'none';
    makePanelDraggable(panel, closeThisPanel);
    return panel;
}

// --- Zarządzanie Ustawieniami i Panele ---

function saveSettings() {
    const settings = {
        theme: document.body.getAttribute('data-theme'),
        rounded: document.body.getAttribute('data-style-rounded'),
        shadow: document.body.getAttribute('data-style-shadow'),
    };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

function loadSettings() {
    const savedSettings = localStorage.getItem(SETTINGS_KEY);
    if (savedSettings) {
        const settings = JSON.parse(savedSettings);
        document.body.setAttribute('data-theme', settings.theme || 'dark');
        document.body.setAttribute('data-style-rounded', settings.rounded || 'true');
        document.body.setAttribute('data-style-shadow', settings.shadow || 'true');
    }
}

function createSettingsPanel() {
    const contentHTML = `
                <div class="settings-item">
                    <label for="theme-switch">Ciemny Motyw</label>
                    <label class="switch"><input type="checkbox" id="theme-switch"><span class="slider"></span></label>
                </div>
                <div class="settings-item">
                    <label for="round-switch">Zaokrąglenie</label>
                    <label class="switch"><input type="checkbox" id="round-switch"><span class="slider"></span></label>
                </div>
                <div class="settings-item">
                    <label for="shadow-switch">Cienie</label>
                    <label class="switch"><input type="checkbox" id="shadow-switch"><span class="slider"></span></label>
                </div>`;
    const panel = createFloatingPanel('settings-panel', 'Ustawienia Wyglądu', 'fa-solid fa-sliders', contentHTML);

    // Theme checkbox handler
    const themeSwitch = panel.querySelector('#theme-switch');
    themeSwitch.checked = document.body.getAttribute('data-theme') === 'dark';
    themeSwitch.addEventListener('change', (e) => {
        document.body.setAttribute('data-theme', e.target.checked ? 'dark' : 'light');

        // Sync with Monaco settings panel if it exists
        const darkModeCheckbox = document.getElementById('dark-mode');
        if (darkModeCheckbox) {
            darkModeCheckbox.checked = e.target.checked;
        }

        // Update Monaco settings if they exist
        if (typeof monacoSettings !== 'undefined') {
            monacoSettings.appTheme = e.target.checked ? 'dark' : 'light';
            monacoSettings.theme = e.target.checked ? 'vs-dark' : 'vs-light';
            localStorage.setItem('monaco_editor_settings', JSON.stringify(monacoSettings));
        }

        // Apply Monaco theme if editor exists
        if (monacoEditor) {
            const monacoTheme = e.target.checked ? 'vs-dark' : 'vs-light';
            monaco.editor.setTheme(monacoTheme);
        }

        saveSettings();
        showNotification(`Motyw aplikacji: ${e.target.checked ? 'Ciemny' : 'Jasny'}`, 'success');
    });

    const roundSwitch = panel.querySelector('#round-switch');
    roundSwitch.checked = document.body.getAttribute('data-style-rounded') === 'true';
    roundSwitch.addEventListener('change', (e) => {
        document.body.setAttribute('data-style-rounded', String(e.target.checked));
        saveSettings();
    });

    const shadowSwitch = panel.querySelector('#shadow-switch');
    shadowSwitch.checked = document.body.getAttribute('data-style-shadow') === 'true';
    shadowSwitch.addEventListener('change', (e) => {
        document.body.setAttribute('data-style-shadow', String(e.target.checked));
        saveSettings();
    });
    return panel;
}

function createAboutPanel() {
    const contentHTML = `
                <div style="color: var(--kolor-text-secondary); line-height: 1.6; font-size: 0.9rem;">
                    <p><strong>Wersja:</strong> 2.1.2</p>
                    <p><strong>Autor:</strong> Gemini</p>
                    <p style="margin-top: 1rem;">To jest w pełni funkcjonalny edytor tekstu z zaawansowanymi opcjami transformacji i konfigurowalnym interfejsem.</p>
                </div>
            `;
    const modal = createFloatingPanel('about-modal', 'O Aplikacji', 'fa-solid fa-info-circle', contentHTML);
    modal.style.width = '320px';
    return modal;
}

function togglePanel(panelId, createFn, buttonEl) {
    let panel = document.getElementById(panelId);

    if (panel && panel.style.display === 'flex') {
        panel.style.display = 'none';
        buttonEl.classList.remove('active');
    } else {
        if (!panel) {
            panel = createFn();
        }
        panel.style.display = 'flex';
        buttonEl.classList.add('active');
    }
}

// --- Funkcje Nawigacji Zakładek ---

function switchTab(tabName) {
    // Remove active class from all tabs
    document.querySelectorAll('.nav-tab').forEach(tab => {
        tab.classList.remove('active');
    });

    // Add active class to clicked tab
    document.querySelector(`[data-tab="${tabName}"]`).classList.add('active');

    // Hide all sections
    document.getElementById('transformations-sidebar').classList.add('hidden');
    document.getElementById('notes-sidebar').classList.add('hidden');

    // Show selected section
    document.getElementById(`${tabName}-sidebar`).classList.remove('hidden');

    // Load notes if switching to notes tab
    if (tabName === 'notes') {
        displaySavedNotes();
    }

    showNotification(`Przełączono na zakładkę: ${tabName === 'transformations' ? 'Transformacje' : 'Notatki'}`);
}

// --- Funkcje Notatek ---

function saveNote() {
    const noteText = monacoEditor ? monacoEditor.getValue().trim() : '';
    if (!noteText) {
        showNotification('Brak tekstu do zapisania jako notatka.', 'warning');
        return;
    }

    showInputModal(
        'Jak chcesz nazwać tę notatkę?',
        'Wprowadź tytuł notatki...',
        (noteTitle) => {
            const note = {
                id: Date.now(),
                title: noteTitle || `Notatka ${new Date().toLocaleString()}`,
                content: noteText,
                language: currentLanguage, // Zapisz aktualnie wybrany język
                date: new Date().toISOString(),
                preview: noteText.substring(0, 100) + (noteText.length > 100 ? '...' : '')
            };

            const existingNotes = JSON.parse(localStorage.getItem(NOTES_KEY) || '[]');
            existingNotes.unshift(note);
            localStorage.setItem(NOTES_KEY, JSON.stringify(existingNotes));

            displaySavedNotes();
            const languageInfo = currentLanguage !== 'text' ? ` (${getLanguageDisplayName(currentLanguage)})` : '';
            showNotification(`Notatka "${noteTitle}" została zapisana!${languageInfo}`, 'success');
        }
    );
}

function loadNotes() {
    displaySavedNotes();
    showNotification('Notatki zostały wczytane.');
}

function displaySavedNotes() {
    const notes = JSON.parse(localStorage.getItem(NOTES_KEY) || '[]');

    if (notes.length === 0) {
        savedNotesContainer.innerHTML = '<p style="text-align: center; color: var(--kolor-text-secondary); font-style: italic;">Brak zapisanych notatek</p>';
        return;
    }

    savedNotesContainer.innerHTML = notes.map(note => `
        <div class="note-item" onclick="loadNoteToEditor('${note.id}')">
            <div class="note-item-header">
                <div class="note-item-title">${note.title}</div>
                <div class="note-item-date">${new Date(note.date).toLocaleDateString()}</div>
            </div>
            ${note.language && note.language !== 'text' ?
            `<div class="note-item-language">
                    <i class="fa-solid fa-code"></i> ${getLanguageDisplayName(note.language)}
                </div>` : ''
        }
            <div class="note-item-preview">${note.preview}</div>
            <div class="note-item-actions">
                <button class="note-action-btn" onclick="event.stopPropagation(); loadNoteToEditor('${note.id}')">
                    <i class="fa-solid fa-eye"></i> Wczytaj
                </button>
                <button class="note-action-btn delete-btn" onclick="event.stopPropagation(); deleteNote('${note.id}')">
                    <i class="fa-solid fa-trash"></i> Usuń
                </button>
            </div>
        </div>
    `).join('');
}

function loadNoteToEditor(noteId) {
    const notes = JSON.parse(localStorage.getItem(NOTES_KEY) || '[]');
    const note = notes.find(n => n.id == noteId);

    if (note) {
        // Wczytaj zawartość
        if (monacoEditor) {
            monacoEditor.setValue(note.content);
        }

        // Przywróć język składni jeśli został zapisany
        if (note.language && note.language !== currentLanguage) {
            currentLanguage = note.language;
            if (languageSelector) {
                languageSelector.value = note.language;
            }
            if (monacoEditor) {
                monaco.editor.setModelLanguage(monacoEditor.getModel(), note.language);
            }
            showNotification(`Wczytano notatkę: ${note.title} (${getLanguageDisplayName(note.language)})`, 'success');
        } else {
            showNotification(`Wczytano notatkę: ${note.title}`, 'success');
        }
    }
}

function deleteNote(noteId) {
    showConfirmationModal('Czy na pewno chcesz usunąć tę notatkę?', () => {
        const notes = JSON.parse(localStorage.getItem(NOTES_KEY) || '[]');
        const filteredNotes = notes.filter(n => n.id != noteId);
        localStorage.setItem(NOTES_KEY, JSON.stringify(filteredNotes));
        displaySavedNotes();
        showNotification('Notatka została usunięta.', 'success');
    });
}

function clearAllNotes() {
    showConfirmationModal('Czy na pewno chcesz usunąć wszystkie notatki? Tej operacji nie można cofnąć.', () => {
        localStorage.removeItem(NOTES_KEY);
        displaySavedNotes();
        showNotification('Wszystkie notatki zostały usunięte.', 'success');
    });
}

function exportNotes() {
    const notes = JSON.parse(localStorage.getItem(NOTES_KEY) || '[]');

    if (notes.length === 0) {
        showNotification('Brak notatek do eksportu.', 'warning');
        return;
    }

    const dataStr = JSON.stringify(notes, null, 2);
    const dataBlob = new Blob([dataStr], { type: 'application/json' });

    const link = document.createElement('a');
    link.href = URL.createObjectURL(dataBlob);
    link.download = `notatki_${new Date().toISOString().split('T')[0]}.json`;
    link.click();

    showNotification('Notatki zostały wyeksportowane!', 'success');
}

function importNotes() {
    importNotesInput.click();
}

// Event listener for file import
if (importNotesInput) {
    importNotesInput.addEventListener('change', (event) => {
        const file = event.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const importedNotes = JSON.parse(e.target.result);
                if (Array.isArray(importedNotes)) {
                    const existingNotes = JSON.parse(localStorage.getItem(NOTES_KEY) || '[]');
                    const mergedNotes = [...importedNotes, ...existingNotes];
                    localStorage.setItem(NOTES_KEY, JSON.stringify(mergedNotes));
                    displaySavedNotes();
                    showNotification(`Zaimportowano ${importedNotes.length} notatek!`, 'success');
                } else {
                    throw new Error('Nieprawidłowy format pliku');
                }
            } catch (error) {
                showNotification('Błąd podczas importowania notatek. Sprawdź format pliku.', 'error');
            }
        };
        reader.readAsText(file);

        // Clear the input
        event.target.value = '';
    });
}

// --- Monaco Editor Functions ---

function initializeMonacoEditor() {
    if (!window.require || !editorContainer) return;

    require.config({
        paths: {
            'vs': 'https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/0.44.0/min/vs'
        }
    });

    require(['vs/editor/editor.main'], function () {
        // Load settings from localStorage
        const savedSettings = localStorage.getItem('monaco_editor_settings');
        if (savedSettings) {
            monacoSettings = { ...monacoSettings, ...JSON.parse(savedSettings) };
        }

        // Apply saved app theme or detect current theme
        if (monacoSettings.appTheme) {
            document.body.setAttribute('data-theme', monacoSettings.appTheme);
        } else {
            // Detect current theme and save it
            const currentTheme = document.body.getAttribute('data-theme') || 'dark';
            monacoSettings.appTheme = currentTheme;
        }

        // Use saved Monaco theme or default based on app theme
        if (!savedSettings || !monacoSettings.theme) {
            // Only set default if no saved settings exist
            const bodyTheme = document.body.getAttribute('data-theme');
            monacoSettings.theme = bodyTheme === 'dark' ? 'vs-dark' : 'vs-light';
        }

        // Update monacoTheme variable to match the saved/determined theme
        monacoTheme = monacoSettings.theme;

        // Save initial settings
        localStorage.setItem('monaco_editor_settings', JSON.stringify(monacoSettings));

        monacoEditor = monaco.editor.create(editorContainer, {
            value: 'Wpisz lub wklej tekst tutaj...',
            language: currentLanguage,
            theme: monacoSettings.theme,
            fontSize: monacoSettings.fontSize,
            fontFamily: monacoSettings.fontFamily,
            lineHeight: monacoSettings.lineHeight,
            lineNumbers: monacoSettings.lineNumbers,
            wordWrap: monacoSettings.wordWrap,
            minimap: { enabled: monacoSettings.minimap },
            matchBrackets: monacoSettings.matchBrackets,
            renderLineHighlight: monacoSettings.renderLineHighlight,
            folding: monacoSettings.folding,
            tabSize: monacoSettings.tabSize,
            insertSpaces: monacoSettings.insertSpaces,
            autoIndent: monacoSettings.autoIndent,
            smoothScrolling: monacoSettings.smoothScrolling,
            scrollBeyondLastLine: monacoSettings.scrollBeyondLastLine,
            automaticLayout: true,
            selectOnLineNumbers: true,
            roundedSelection: false,
            readOnly: false,
            cursorStyle: 'line',
            scrollbar: {
                vertical: 'visible',
                horizontal: 'visible',
                useShadows: false,
                verticalHasArrows: false,
                horizontalHasArrows: false
            },
            // Default bracket guides settings - enabled by default
            guides: {
                bracketPairs: true,
                bracketPairsHorizontal: true,
                highlightActiveBracketPair: true,
                indentation: true,
                highlightActiveIndentation: true
            },
            bracketPairColorization: {
                enabled: true,
                independentColorPoolPerBracketType: true
            }
        });

        // Add keyboard shortcuts
        monacoEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyF, function () {
            monacoEditor.getAction('actions.find').run();
        });

        monacoEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Slash, function () {
            monacoEditor.getAction('editor.action.commentLine').run();
        });

        monacoEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Alt | monaco.KeyCode.KeyF, function () {
            formatCode();
        });

        monacoEditor.addCommand(monaco.KeyMod.Shift | monaco.KeyMod.Alt | monaco.KeyCode.KeyF, function () {
            formatCode();
        });

        // Add Ctrl+Shift+B shortcut for bracket guides toggle
        monacoEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyB, function () {
            toggleBracketGuides();
        });

        // Auto-save functionality
        setupAutoSave();

        // Update theme toggle button text
        updateThemeToggleButton();
        updateLineNumbersToggleButton();
        updateBracketGuidesButton();
    });
}

function changeLanguage(language) {
    currentLanguage = language;
    if (monacoEditor) {
        monaco.editor.setModelLanguage(monacoEditor.getModel(), language);
    }
    showNotification(`Język zmieniony na: ${getLanguageDisplayName(language)}`);
}

function getLanguageDisplayName(lang) {
    const languageNames = {
        'plaintext': 'Zwykły tekst',
        'javascript': 'JavaScript',
        'html': 'HTML',
        'css': 'CSS',
        'python': 'Python',
        'java': 'Java',
        'cpp': 'C++',
        'sql': 'SQL',
        'xml': 'XML',
        'json': 'JSON',
        'markdown': 'Markdown',
        'php': 'PHP',
        'shell': 'Shell',
        'typescript': 'TypeScript',
        'yaml': 'YAML'
    };
    return languageNames[lang] || lang;
}

// Removed toggleTheme and updateThemeToggleButton - functionality moved to Monaco settings panel

function toggleLineNumbers() {
    lineNumbersEnabled = !lineNumbersEnabled;

    if (monacoEditor) {
        monacoEditor.updateOptions({
            lineNumbers: lineNumbersEnabled ? 'on' : 'off'
        });
    }

    updateLineNumbersToggleButton();
    showNotification(`Numeracja linii ${lineNumbersEnabled ? 'włączona' : 'wyłączona'}`);
}

function updateLineNumbersToggleButton() {
    if (lineNumbersToggle) {
        if (lineNumbersEnabled) {
            lineNumbersToggle.classList.add('active');
        } else {
            lineNumbersToggle.classList.remove('active');
        }
    }
}

function toggleBracketGuides() {
    if (!monacoEditor) {
        showNotification('Edytor nie jest dostępny.', 'error');
        return;
    }

    // Cycle through 3 states: active -> true -> false -> active
    switch (bracketGuidesState) {
        case 'active':
            bracketGuidesState = 'true';
            break;
        case 'true':
            bracketGuidesState = 'false';
            break;
        case 'false':
            bracketGuidesState = 'active';
            break;
    }

    // Apply the bracket guides settings based on state
    let guidesConfig;
    let colorization;
    let statusMessage;

    switch (bracketGuidesState) {
        case 'active':
            // Active: show guides only for current active bracket pair
            guidesConfig = {
                bracketPairs: 'active',
                bracketPairsHorizontal: 'active',
                highlightActiveBracketPair: true,
                indentation: true,
                highlightActiveIndentation: true
            };
            colorization = {
                enabled: true,
                independentColorPoolPerBracketType: true
            };
            statusMessage = 'Prowadnice nawiasów: Aktywne (tylko bieżące)';
            break;

        case 'true':
            // True: show guides for all bracket pairs + highlight active
            guidesConfig = {
                bracketPairs: true,
                bracketPairsHorizontal: true,
                highlightActiveBracketPair: true,
                indentation: true,
                highlightActiveIndentation: true
            };
            colorization = {
                enabled: true,
                independentColorPoolPerBracketType: true
            };
            statusMessage = 'Prowadnice nawiasów: Wszystkie (+ aktywne)';
            break;

        case 'false':
            // False: disable all bracket guides
            guidesConfig = {
                bracketPairs: false,
                bracketPairsHorizontal: false,
                highlightActiveBracketPair: false,
                indentation: true, // Keep indentation guides
                highlightActiveIndentation: true
            };
            colorization = {
                enabled: false,
                independentColorPoolPerBracketType: false
            };
            statusMessage = 'Prowadnice nawiasów: Wyłączone';
            break;
    }

    // Update Monaco Editor options
    monacoEditor.updateOptions({
        guides: guidesConfig,
        bracketPairColorization: colorization
    });

    updateBracketGuidesButton();
    showNotification(statusMessage, 'success');
}

function updateBracketGuidesButton() {
    const button = document.getElementById('bracket-guides-toggle');
    if (button) {
        // Remove all state classes
        button.classList.remove('active', 'partial', 'disabled');

        // Apply styling based on current state
        switch (bracketGuidesState) {
            case 'active':
                button.classList.add('partial');
                button.style.backgroundColor = 'var(--kolor-warning)';
                button.style.color = 'white';
                button.title = 'Prowadnice: Aktywne (Ctrl+Shift+B)';
                break;
            case 'true':
                button.classList.add('active');
                button.style.backgroundColor = 'var(--kolor-primary)';
                button.style.color = 'white';
                button.title = 'Prowadnice: Wszystkie (Ctrl+Shift+B)';
                break;
            case 'false':
                button.classList.add('disabled');
                button.style.backgroundColor = '';
                button.style.color = '';
                button.title = 'Prowadnice: Wyłączone (Ctrl+Shift+B)';
                break;
        }
    }
}

// --- Code Formatting Functions ---

function formatCode() {
    if (!monacoEditor) {
        showNotification('Edytor nie jest dostępny.', 'error');
        return;
    }

    const code = monacoEditor.getValue();
    if (!code.trim()) {
        showNotification('Brak kodu do sformatowania.', 'warning');
        return;
    }

    try {
        let formattedCode;
        const options = {
            tabWidth: 4,
            useTabs: false,
            semi: true,
            singleQuote: true,
            trailingComma: 'es5',
            bracketSpacing: true,
            arrowParens: 'avoid',
            printWidth: 80
        };

        switch (currentLanguage) {
            case 'javascript':
                if (window.prettier && window.prettierPlugins?.babel) {
                    formattedCode = prettier.format(code, {
                        ...options,
                        parser: 'babel',
                        plugins: [window.prettierPlugins.babel]
                    });
                } else {
                    formattedCode = basicFormat(code);
                }
                break;

            case 'htmlmixed':
                if (window.prettier && window.prettierPlugins?.html) {
                    formattedCode = prettier.format(code, {
                        ...options,
                        parser: 'html',
                        plugins: [window.prettierPlugins.html]
                    });
                } else {
                    formattedCode = formatHTML(code);
                }
                break;

            case 'css':
                if (window.prettier && window.prettierPlugins?.postcss) {
                    formattedCode = prettier.format(code, {
                        ...options,
                        parser: 'css',
                        plugins: [window.prettierPlugins.postcss]
                    });
                } else {
                    formattedCode = formatCSS(code);
                }
                break;

            case 'markdown':
                if (window.prettier && window.prettierPlugins?.markdown) {
                    formattedCode = prettier.format(code, {
                        ...options,
                        parser: 'markdown',
                        plugins: [window.prettierPlugins.markdown]
                    });
                } else {
                    formattedCode = code; // Keep markdown as-is if no parser
                }
                break;

            case 'json':
                try {
                    // Validate and format JSON
                    const parsed = JSON.parse(code);
                    formattedCode = JSON.stringify(parsed, null, 4);
                } catch (e) {
                    throw new Error('Nieprawidłowy format JSON');
                }
                break;

            case 'xml':
                formattedCode = formatXML(code);
                break;

            case 'sql':
                formattedCode = formatSQL(code);
                break;

            default:
                // For unsupported languages, do basic formatting
                formattedCode = basicFormat(code);
                break;
        }

        monacoEditor.setValue(formattedCode);
        showNotification(`Kod został sformatowany (${getLanguageDisplayName(currentLanguage)})!`, 'success');

    } catch (error) {
        console.error('Formatting error:', error);
        showNotification(`Błąd formatowania: ${error.message}`, 'error');
    }
}

function formatXML(code) {
    // Basic XML formatting
    const formatted = code
        .replace(/></g, '>\n<')
        .replace(/^\s*\n/gm, '')
        .split('\n');

    let indent = 0;
    const indentSize = 4;

    return formatted.map(line => {
        const trimmed = line.trim();
        if (trimmed.match(/<\/\w/)) {
            indent -= indentSize;
        }

        const result = ' '.repeat(Math.max(0, indent)) + trimmed;

        if (trimmed.match(/<\w[^>]*[^\/]>/) && !trimmed.match(/<\/\w/)) {
            indent += indentSize;
        }

        return result;
    }).join('\n');
}

function formatSQL(code) {
    // Basic SQL formatting
    const keywords = ['SELECT', 'FROM', 'WHERE', 'JOIN', 'INNER JOIN', 'LEFT JOIN', 'RIGHT JOIN',
        'ORDER BY', 'GROUP BY', 'HAVING', 'INSERT', 'UPDATE', 'DELETE', 'CREATE',
        'DROP', 'ALTER', 'INDEX', 'TABLE', 'DATABASE', 'AND', 'OR', 'NOT', 'IN',
        'EXISTS', 'BETWEEN', 'LIKE', 'IS', 'NULL', 'DISTINCT', 'AS', 'ON'];

    let formatted = code
        .replace(/\s+/g, ' ')
        .trim();

    keywords.forEach(keyword => {
        const regex = new RegExp(`\\b${keyword}\\b`, 'gi');
        formatted = formatted.replace(regex, keyword.toUpperCase());
    });

    return formatted
        .replace(/,\s*/g, ',\n    ')
        .replace(/\bFROM\b/g, '\nFROM')
        .replace(/\bWHERE\b/g, '\nWHERE')
        .replace(/\bJOIN\b/g, '\nJOIN')
        .replace(/\bORDER BY\b/g, '\nORDER BY')
        .replace(/\bGROUP BY\b/g, '\nGROUP BY')
        .replace(/\bHAVING\b/g, '\nHAVING');
}

function basicFormat(code) {
    // Basic indentation for unsupported languages
    const lines = code.split('\n');
    let indent = 0;
    const indentSize = 4;

    return lines.map(line => {
        const trimmed = line.trim();

        if (trimmed.includes('}') || trimmed.includes(']') || trimmed.includes(')')) {
            indent = Math.max(0, indent - indentSize);
        }

        const result = ' '.repeat(indent) + trimmed;

        if (trimmed.includes('{') || trimmed.includes('[') || trimmed.includes('(')) {
            indent += indentSize;
        }

        return result;
    }).join('\n');
}

function formatCSS(code) {
    // Basic CSS formatting
    let formatted = code
        .replace(/\s*{\s*/g, ' {\n    ')
        .replace(/;\s*/g, ';\n    ')
        .replace(/\s*}\s*/g, '\n}\n')
        .replace(/,\s*/g, ',\n')
        .replace(/\n\s*\n/g, '\n')
        .trim();

    // Fix indentation
    const lines = formatted.split('\n');
    let indent = 0;
    const indentSize = 4;

    return lines.map(line => {
        const trimmed = line.trim();

        if (trimmed.includes('}')) {
            indent = Math.max(0, indent - indentSize);
        }

        const result = ' '.repeat(indent) + trimmed;

        if (trimmed.includes('{')) {
            indent += indentSize;
        }

        return result;
    }).join('\n');
}

function formatHTML(code) {
    // Basic HTML formatting
    const formatted = code
        .replace(/></g, '>\n<')
        .replace(/^\s*\n/gm, '')
        .split('\n');

    let indent = 0;
    const indentSize = 4;
    const selfClosingTags = ['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'];

    return formatted.map(line => {
        const trimmed = line.trim();

        // Closing tag
        if (trimmed.match(/<\/\w/)) {
            indent -= indentSize;
        }

        const result = ' '.repeat(Math.max(0, indent)) + trimmed;

        // Opening tag (not self-closing)
        if (trimmed.match(/<\w[^>]*[^\/]>/) && !trimmed.match(/<\/\w/) && !selfClosingTags.some(tag => trimmed.includes(`<${tag}`))) {
            indent += indentSize;
        }

        return result;
    }).join('\n');
}

// --- Event Listeners for CodeMirror ---

if (languageSelector) {
    languageSelector.addEventListener('change', (e) => {
        changeLanguage(e.target.value);
    });
}

// --- Główna Logika Aplikacji (Menu Kontekstowe) ---

document.addEventListener('DOMContentLoaded', () => {
    loadSettings();
    displaySavedNotes();

    // Initialize Monaco Editor after DOM is loaded
    setTimeout(() => {
        initializeMonacoEditor();
    }, 100);

    document.addEventListener('contextmenu', function (e) {
        e.preventDefault();

        document.getElementById('custom-context-menu')?.remove();

        const menu = document.createElement('div');
        menu.id = 'custom-context-menu';
        menu.classList.add('context-menu');

        const menuStructure = [{
            group: 'Aplikacja',
            icon: 'ti ti-settings',
            items: [{
                text: 'Ustawienia Wyglądu',
                icon: 'fa-solid fa-sliders',
                action: () => togglePanel('settings-panel', createSettingsPanel, document.querySelector('button[onclick*="settings-panel"]'))
            }, {
                text: 'O Aplikacji',
                icon: 'fa-solid fa-info-circle',
                action: () => togglePanel('about-modal', createAboutPanel, document.querySelector('button[onclick*="about-modal"]'))
            }, {
                text: 'Odśwież',
                icon: 'fa-solid fa-sync',
                action: () => location.reload()
            }]
        }, {
            group: 'Narzędzia i Informacje',
            icon: 'ti ti-tool',
            items: [{
                text: 'uBlock Origin',
                icon: 'fa-solid fa-shield-halved',
                action: () => window.open('https://addons.mozilla.org/pl/firefox/addon/ublock-origin/', '_blank')
            }, {
                text: 'Dark Reader',
                icon: 'fa-solid fa-moon',
                action: () => window.open('https://addons.mozilla.org/pl/firefox/addon/darkreader/', '_blank')
            }]
        }];

        menuStructure.forEach((group, groupIndex) => {
            const groupHeader = document.createElement('div');
            groupHeader.classList.add('context-menu-group-header');
            groupHeader.innerHTML = `<i class="${group.icon}"></i><span>${group.group}</span>`;
            menu.appendChild(groupHeader);

            group.items.forEach(option => {
                const item = document.createElement('div');
                item.classList.add('context-menu-item');
                item.innerHTML = `<i class="${option.icon}"></i><span>${option.text}</span>`;
                item.addEventListener('click', () => {
                    option.action();
                    document.getElementById('custom-context-menu')?.remove();
                });
                menu.appendChild(item);
            });

            if (groupIndex < menuStructure.length - 1) {
                const divider = document.createElement('div');
                divider.classList.add('context-menu-divider');
                menu.appendChild(divider);
            }
        });

        document.body.appendChild(menu);
        const {
            clientX: mouseX,
            clientY: mouseY
        } = e;
        const {
            innerWidth,
            innerHeight
        } = window;
        const menuWidth = menu.offsetWidth;
        const menuHeight = menu.offsetHeight;

        menu.style.left = `${mouseX + menuWidth > innerWidth ? mouseX - menuWidth : mouseX}px`;
        menu.style.top = `${mouseY + menuHeight > innerHeight ? mouseY - menuHeight : mouseY}px`;
    });

    document.addEventListener('click', (e) => {
        const menu = document.getElementById('custom-context-menu');
        if (menu && !menu.contains(e.target) && !e.target.closest('.floating-panel')) {
            menu.remove();
        }
    });
});

// --- Monaco Settings Functions ---

function createMonacoSettingsModal() {
    // Remove existing modal if it exists
    const existingModal = document.getElementById('monaco-settings-modal');
    if (existingModal) {
        existingModal.remove();
    }

    // Create modal HTML
    const modalHTML = `
        <div id="monaco-settings-modal" class="modal hidden">
            <div class="modal-content">
                <div class="modal-header">
                    <h2><i class="fa-solid fa-cog"></i> Ustawienia Monaco Editor</h2>
                    <button onclick="hideMonacoSettings()" class="modal-close">
                        <i class="fa-solid fa-times"></i>
                    </button>
                </div>
                <div class="modal-body">
                    <div class="settings-grid">
                        <!-- Appearance Settings -->
                        <div class="settings-section">
                            <h3><i class="fa-solid fa-palette"></i> Wygląd</h3>

                            <div class="setting-item">
                                <label>
                                    <input type="checkbox" id="dark-mode" checked>
                                    <span class="checkmark"></span>
                                    Ciemny motyw
                                </label>
                            </div>

                            <div class="setting-item">
                                <label for="monaco-font-size">Rozmiar czcionki:</label>
                                <input type="range" id="monaco-font-size" class="setting-control" min="10" max="24" value="14">
                                <span id="font-size-value">14px</span>
                            </div>

                            <div class="setting-item">
                                <label for="monaco-font-family">Czcionka:</label>
                                <select id="monaco-font-family" class="setting-control">
                                    <option value="JetBrains Mono, Fira Code, Source Code Pro, IBM Plex Mono, Inconsolata, monospace">JetBrains Mono (z fallback)</option>
                                    <option value="Fira Code, JetBrains Mono, Source Code Pro, IBM Plex Mono, Inconsolata, monospace">Fira Code (z fallback)</option>
                                    <option value="Source Code Pro, JetBrains Mono, Fira Code, IBM Plex Mono, Inconsolata, monospace">Source Code Pro (z fallback)</option>
                                    <option value="IBM Plex Mono, JetBrains Mono, Fira Code, Source Code Pro, Inconsolata, monospace">IBM Plex Mono (z fallback)</option>
                                    <option value="Inconsolata, JetBrains Mono, Fira Code, Source Code Pro, IBM Plex Mono, monospace">Inconsolata (z fallback)</option>
                                    <option value="Roboto Mono, monospace">Roboto Mono</option>
                                    <option value="Consolas, monospace">Consolas</option>
                                    <option value="Monaco, monospace">Monaco</option>
                                    <option value="Courier New, monospace">Courier New</option>
                                </select>
                            </div>

                            <div class="setting-item">
                                <label for="monaco-line-height">Wysokość linii:</label>
                                <input type="range" id="monaco-line-height" class="setting-control" min="1" max="3" step="0.1" value="1.5">
                                <span id="line-height-value">1.5</span>
                            </div>

                            <div class="setting-item">
                                <label>
                                    <input type="checkbox" id="app-rounded" checked>
                                    <span class="checkmark"></span>
                                    Zaokrąglone rogi
                                </label>
                            </div>

                            <div class="setting-item">
                                <label>
                                    <input type="checkbox" id="app-shadows" checked>
                                    <span class="checkmark"></span>
                                    Cienie elementów
                                </label>
                            </div>
                        </div>

                        <!-- Editor Features -->
                        <div class="settings-section">
                            <h3><i class="fa-solid fa-tools"></i> Funkcje edytora</h3>

                            <div class="setting-item">
                                <label>
                                    <input type="checkbox" id="monaco-minimap" checked>
                                    <span class="checkmark"></span>
                                    Pokaż minimapę
                                </label>
                            </div>

                            <div class="setting-item">
                                <label>
                                    <input type="checkbox" id="monaco-word-wrap" checked>
                                    <span class="checkmark"></span>
                                    Zawijanie wierszy
                                </label>
                            </div>

                            <div class="setting-item">
                                <label>
                                    <input type="checkbox" id="monaco-line-numbers" checked>
                                    <span class="checkmark"></span>
                                    Numeracja linii
                                </label>
                            </div>

                            <div class="setting-item">
                                <label>
                                    <input type="checkbox" id="monaco-brackets" checked>
                                    <span class="checkmark"></span>
                                    Podświetlanie nawiasów
                                </label>
                            </div>

                            <div class="setting-item">
                                <label>
                                    <input type="checkbox" id="monaco-active-line" checked>
                                    <span class="checkmark"></span>
                                    Podświetlanie aktywnej linii
                                </label>
                            </div>

                            <div class="setting-item">
                                <label>
                                    <input type="checkbox" id="monaco-folding" checked>
                                    <span class="checkmark"></span>
                                    Składanie kodu
                                </label>
                            </div>
                        </div>

                        <!-- Indentation Settings -->
                        <div class="settings-section">
                            <h3><i class="fa-solid fa-indent"></i> Wcięcia</h3>

                            <div class="setting-item">
                                <label for="monaco-tab-size">Rozmiar tabulatora:</label>
                                <input type="number" id="monaco-tab-size" class="setting-control" min="1" max="8" value="4">
                            </div>

                            <div class="setting-item">
                                <label>
                                    <input type="checkbox" id="monaco-insert-spaces" checked>
                                    <span class="checkmark"></span>
                                    Używaj spacji zamiast tabulatorów
                                </label>
                            </div>

                            <div class="setting-item">
                                <label>
                                    <input type="checkbox" id="monaco-auto-indent" checked>
                                    <span class="checkmark"></span>
                                    Automatyczne wcięcia
                                </label>
                            </div>
                        </div>

                        <!-- Scrolling Settings -->
                        <div class="settings-section">
                            <h3><i class="fa-solid fa-arrows-alt-v"></i> Przewijanie</h3>

                            <div class="setting-item">
                                <label>
                                    <input type="checkbox" id="monaco-smooth-scrolling" checked>
                                    <span class="checkmark"></span>
                                    Płynne przewijanie
                                </label>
                            </div>

                            <div class="setting-item">
                                <label>
                                    <input type="checkbox" id="monaco-scroll-beyond" checked>
                                    <span class="checkmark"></span>
                                    Przewijanie poza ostatnią linię
                                </label>
                            </div>

                            <div class="setting-item">
                                <label for="monaco-scroll-sensitivity">Czułość przewijania:</label>
                                <input type="range" id="monaco-scroll-sensitivity" class="setting-control" min="1" max="10" value="3">
                                <span id="scroll-sensitivity-value">3</span>
                            </div>
                        </div>
                    </div>
                </div>
                <div class="modal-footer">
                    <button onclick="resetMonacoSettings()" class="btn btn-secondary">
                        <i class="fa-solid fa-undo"></i> Przywróć domyślne
                    </button>
                    <button onclick="applyMonacoSettings()" class="btn btn-primary">
                        <i class="fa-solid fa-check"></i> Zastosuj
                    </button>
                    <button onclick="hideMonacoSettings()" class="btn btn-secondary">
                        <i class="fa-solid fa-times"></i> Zamknij
                    </button>
                </div>
            </div>
        </div>
    `;

    // Add modal to page
    document.body.insertAdjacentHTML('beforeend', modalHTML);

    return document.getElementById('monaco-settings-modal');
}

function showMonacoSettings() {
    // Create modal if it doesn't exist
    let modal = document.getElementById('monaco-settings-modal');
    if (!modal) {
        modal = createMonacoSettingsModal();
    }

    // Load current settings into form
    loadSettingsToForm();

    // Show modal
    modal.classList.remove('hidden');
    document.body.classList.add('modal-open');
}

function hideMonacoSettings() {
    const modal = document.getElementById('monaco-settings-modal');
    if (modal) {
        modal.classList.add('hidden');
        document.body.classList.remove('modal-open');

        // Optional: Remove modal from DOM after animation
        setTimeout(() => {
            if (modal && modal.classList.contains('hidden')) {
                modal.remove();
            }
        }, 300); // Match CSS transition time
    }
}

function loadSettingsToForm() {
    // Load settings from localStorage or use defaults
    const savedSettings = localStorage.getItem('monaco_editor_settings');
    if (savedSettings) {
        monacoSettings = { ...monacoSettings, ...JSON.parse(savedSettings) };
    }

    // Update form controls
    document.getElementById('dark-mode').checked = monacoSettings.appTheme === 'dark';
    document.getElementById('monaco-font-size').value = monacoSettings.fontSize;
    document.getElementById('font-size-value').textContent = monacoSettings.fontSize + 'px';
    document.getElementById('monaco-font-family').value = monacoSettings.fontFamily;
    document.getElementById('monaco-line-height').value = monacoSettings.lineHeight;
    document.getElementById('line-height-value').textContent = monacoSettings.lineHeight;

    document.getElementById('monaco-minimap').checked = monacoSettings.minimap;
    document.getElementById('monaco-word-wrap').checked = monacoSettings.wordWrap === 'on';
    document.getElementById('monaco-line-numbers').checked = monacoSettings.lineNumbers === 'on';
    document.getElementById('monaco-brackets').checked = monacoSettings.matchBrackets === 'always';
    document.getElementById('monaco-active-line').checked = monacoSettings.renderLineHighlight === 'all';
    document.getElementById('monaco-folding').checked = monacoSettings.folding;

    document.getElementById('monaco-tab-size').value = monacoSettings.tabSize;
    document.getElementById('monaco-insert-spaces').checked = monacoSettings.insertSpaces;
    document.getElementById('monaco-auto-indent').checked = monacoSettings.autoIndent === 'advanced';

    document.getElementById('monaco-smooth-scrolling').checked = monacoSettings.smoothScrolling;
    document.getElementById('monaco-scroll-beyond').checked = monacoSettings.scrollBeyondLastLine;
    document.getElementById('monaco-scroll-sensitivity').value = monacoSettings.scrollSensitivity;
    document.getElementById('scroll-sensitivity-value').textContent = monacoSettings.scrollSensitivity;

    // Load app style settings
    document.getElementById('app-rounded').checked = document.body.getAttribute('data-style-rounded') === 'true';
    document.getElementById('app-shadows').checked = document.body.getAttribute('data-style-shadow') === 'true';

    // Add event listeners for real-time updates
    setupSettingsEventListeners();
    setupThemeSync();
    setupStyleSync();
}

function setupThemeSync() {
    const darkModeCheckbox = document.getElementById('dark-mode');

    if (darkModeCheckbox) {
        darkModeCheckbox.addEventListener('change', function () {
            const isDarkMode = this.checked;
            const appTheme = isDarkMode ? 'dark' : 'light';
            const monacoTheme = isDarkMode ? 'vs-dark' : 'vs-light';

            // Apply theme immediately for preview
            document.body.setAttribute('data-theme', appTheme);

            // Sync with old settings panel checkbox if it exists
            const oldThemeSwitch = document.getElementById('theme-switch');
            if (oldThemeSwitch) {
                oldThemeSwitch.checked = isDarkMode;
            }

            // Save main application settings immediately
            saveSettings();

            // Apply Monaco theme immediately if editor exists
            if (monacoEditor) {
                monaco.editor.setTheme(monacoTheme);
            }

            // Update Monaco settings
            monacoSettings.appTheme = appTheme;
            monacoSettings.theme = monacoTheme;
            localStorage.setItem('monaco_editor_settings', JSON.stringify(monacoSettings));

            // Show preview notification
            showNotification(`Podgląd motywu: ${isDarkMode ? 'Ciemny' : 'Jasny'}`, 'info');
        });
    }
}

function setupStyleSync() {
    const appRoundedCheckbox = document.getElementById('app-rounded');
    const appShadowsCheckbox = document.getElementById('app-shadows');

    if (appRoundedCheckbox) {
        appRoundedCheckbox.addEventListener('change', function () {
            document.body.setAttribute('data-style-rounded', String(this.checked));
            saveSettings();
            showNotification(`Zaokrąglone rogi: ${this.checked ? 'włączone' : 'wyłączone'}`, 'info');
        });
    }

    if (appShadowsCheckbox) {
        appShadowsCheckbox.addEventListener('change', function () {
            document.body.setAttribute('data-style-shadow', String(this.checked));
            saveSettings();
            showNotification(`Cienie elementów: ${this.checked ? 'włączone' : 'wyłączone'}`, 'info');
        });
    }
}

function setupSettingsEventListeners() {
    // Font size slider
    const fontSizeSlider = document.getElementById('monaco-font-size');
    const fontSizeValue = document.getElementById('font-size-value');
    if (fontSizeSlider && fontSizeValue) {
        fontSizeSlider.addEventListener('input', function () {
            fontSizeValue.textContent = this.value + 'px';
        });
    }

    // Line height slider
    const lineHeightSlider = document.getElementById('monaco-line-height');
    const lineHeightValue = document.getElementById('line-height-value');
    if (lineHeightSlider && lineHeightValue) {
        lineHeightSlider.addEventListener('input', function () {
            lineHeightValue.textContent = this.value;
        });
    }

    // Scroll sensitivity slider
    const scrollSensitivitySlider = document.getElementById('monaco-scroll-sensitivity');
    const scrollSensitivityValue = document.getElementById('scroll-sensitivity-value');
    if (scrollSensitivitySlider && scrollSensitivityValue) {
        scrollSensitivitySlider.addEventListener('input', function () {
            scrollSensitivityValue.textContent = this.value;
        });
    }
}

function applyMonacoSettings() {
    if (!monacoEditor) {
        showNotification('Edytor nie jest dostępny.', 'error');
        return;
    }

    // Collect settings from form
    const isDarkMode = document.getElementById('dark-mode').checked;
    const newSettings = {
        appTheme: isDarkMode ? 'dark' : 'light',
        theme: isDarkMode ? 'vs-dark' : 'vs-light',
        fontSize: parseInt(document.getElementById('monaco-font-size').value),
        fontFamily: document.getElementById('monaco-font-family').value,
        lineHeight: parseFloat(document.getElementById('monaco-line-height').value),
        minimap: document.getElementById('monaco-minimap').checked,
        wordWrap: document.getElementById('monaco-word-wrap').checked ? 'on' : 'off',
        lineNumbers: document.getElementById('monaco-line-numbers').checked ? 'on' : 'off',
        matchBrackets: document.getElementById('monaco-brackets').checked ? 'always' : 'never',
        renderLineHighlight: document.getElementById('monaco-active-line').checked ? 'all' : 'none',
        folding: document.getElementById('monaco-folding').checked,
        tabSize: parseInt(document.getElementById('monaco-tab-size').value),
        insertSpaces: document.getElementById('monaco-insert-spaces').checked,
        autoIndent: document.getElementById('monaco-auto-indent').checked ? 'advanced' : 'none',
        smoothScrolling: document.getElementById('monaco-smooth-scrolling').checked,
        scrollBeyondLastLine: document.getElementById('monaco-scroll-beyond').checked,
        scrollSensitivity: parseInt(document.getElementById('monaco-scroll-sensitivity').value)
    };

    // Update global settings
    monacoSettings = { ...monacoSettings, ...newSettings };

    // Apply application theme and sync with Monaco theme
    document.body.setAttribute('data-theme', newSettings.appTheme);

    // Auto-sync Monaco theme with app theme if not manually set differently
    if (newSettings.appTheme === 'dark' && newSettings.theme === 'vs-light') {
        newSettings.theme = 'vs-dark';
        document.getElementById('monaco-theme').value = 'vs-dark';
    } else if (newSettings.appTheme === 'light' && newSettings.theme === 'vs-dark') {
        newSettings.theme = 'vs-light';
        document.getElementById('monaco-theme').value = 'vs-light';
    }

    // Save main application settings (theme, rounded, shadow)
    saveSettings();

    // Apply settings to Monaco Editor
    monacoEditor.updateOptions({
        theme: newSettings.theme,
        fontSize: newSettings.fontSize,
        fontFamily: newSettings.fontFamily,
        lineHeight: newSettings.lineHeight,
        minimap: { enabled: newSettings.minimap },
        wordWrap: newSettings.wordWrap,
        lineNumbers: newSettings.lineNumbers,
        matchBrackets: newSettings.matchBrackets,
        renderLineHighlight: newSettings.renderLineHighlight,
        folding: newSettings.folding,
        tabSize: newSettings.tabSize,
        insertSpaces: newSettings.insertSpaces,
        autoIndent: newSettings.autoIndent,
        smoothScrolling: newSettings.smoothScrolling,
        scrollBeyondLastLine: newSettings.scrollBeyondLastLine
    });

    // Save settings to localStorage
    localStorage.setItem('monaco_editor_settings', JSON.stringify(monacoSettings));

    showNotification('Ustawienia Monaco Editor zostały zastosowane!', 'success');
    hideMonacoSettings();
}

function resetMonacoSettings() {
    // Reset to default settings
    const defaultSettings = {
        appTheme: 'dark',
        theme: 'vs-dark',
        fontSize: 14,
        fontFamily: 'JetBrains Mono, Fira Code, Source Code Pro, IBM Plex Mono, Inconsolata, monospace',
        lineHeight: 1.5,
        minimap: false,
        wordWrap: 'on',
        lineNumbers: 'on',
        matchBrackets: 'always',
        renderLineHighlight: 'all',
        folding: true,
        tabSize: 4,
        insertSpaces: true,
        autoIndent: 'advanced',
        smoothScrolling: true,
        scrollBeyondLastLine: false,
        scrollSensitivity: 3
    };

    monacoSettings = { ...defaultSettings };

    // Update form with default values
    loadSettingsToForm();

    showNotification('Ustawienia zostały przywrócone do wartości domyślnych.', 'info');
}