const fileInput = document.querySelector("#pdf-file");
const dropZone = document.querySelector("#drop-zone");
const bookName = document.querySelector("#book-name");
const statusEl = document.querySelector("#status");
const pageInfo = document.querySelector("#page-info");
const progressPercent = document.querySelector("#progress-percent");
const progressBar = document.querySelector("#progress-bar");
const readBtn = document.querySelector("#read-btn");
const pauseBtn = document.querySelector("#pause-btn");
const stopBtn = document.querySelector("#stop-btn");
const clearBtn = document.querySelector("#clear-btn");
const bookText = document.querySelector("#book-text");
const voiceSelect = document.querySelector("#voice-select");
const rateInput = document.querySelector("#rate");
const pitchInput = document.querySelector("#pitch");
const rateValue = document.querySelector("#rate-value");
const pitchValue = document.querySelector("#pitch-value");

let voices = [];
let chunks = [];
let currentChunkIndex = 0;
let isSpeaking = false;
let isPaused = false;
let extractedPages = 0;

const setStatus = (message, type = "") => {
  statusEl.textContent = message;
  statusEl.className = `status-pill ${type}`.trim();
};

const setProgress = (value) => {
  const percent = Math.max(0, Math.min(100, Math.round(value)));
  progressBar.style.width = `${percent}%`;
  progressPercent.textContent = `${percent}%`;
};

const updateButtons = () => {
  const hasText = bookText.value.trim().length > 0;
  readBtn.disabled = !hasText || isSpeaking;
  pauseBtn.disabled = !isSpeaking;
  stopBtn.disabled = !isSpeaking && !isPaused;
  clearBtn.disabled = !hasText && !bookName.dataset.loaded;
  pauseBtn.innerHTML = isPaused
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7V5Z" /></svg> Davom'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5h3v14H8zM13 5h3v14h-3z" /></svg> Pauza';
};

const loadVoices = () => {
  voices = window.speechSynthesis?.getVoices() || [];
  voiceSelect.innerHTML = "";

  if (!voices.length) {
    const option = new Option("Brauzer standart ovozi", "");
    voiceSelect.add(option);
    return;
  }

  const preferred = voices
    .map((voice, index) => ({ voice, index }))
    .sort((a, b) => {
      const aScore = /uz|tr|ru|en/i.test(a.voice.lang) ? 0 : 1;
      const bScore = /uz|tr|ru|en/i.test(b.voice.lang) ? 0 : 1;
      return aScore - bScore || a.voice.name.localeCompare(b.voice.name);
    });

  for (const item of preferred) {
    voiceSelect.add(new Option(`${item.voice.name} (${item.voice.lang})`, String(item.index)));
  }
};

const waitForPdfJs = () =>
  new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      if (window.pdfjsLib) {
        window.clearInterval(timer);
        resolve(window.pdfjsLib);
      } else if (Date.now() - startedAt > 10000) {
        window.clearInterval(timer);
        reject(new Error("PDF kutubxonasi yuklanmadi. Internet aloqasini tekshiring."));
      }
    }, 100);
  });

const extractPdfText = async (file) => {
  const pdfjsLib = await waitForPdfJs();
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const pageTexts = [];
  extractedPages = pdf.numPages;

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const text = content.items
      .map((item) => item.str)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

    if (text) {
      pageTexts.push(`Sahifa ${pageNumber}\n${text}`);
    }

    pageInfo.textContent = `${pageNumber}/${pdf.numPages} sahifa`;
    setProgress((pageNumber / pdf.numPages) * 100);
  }

  return pageTexts.join("\n\n");
};

const splitIntoChunks = (text) => {
  const normalized = text.replace(/\s+/g, " ").trim();
  const sentences = normalized.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [normalized];
  const result = [];
  let current = "";

  for (const sentence of sentences) {
    const next = `${current} ${sentence}`.trim();
    if (next.length > 1500 && current) {
      result.push(current);
      current = sentence.trim();
    } else {
      current = next;
    }
  }

  if (current) {
    result.push(current);
  }

  return result;
};

const speakCurrentChunk = () => {
  if (currentChunkIndex >= chunks.length) {
    isSpeaking = false;
    isPaused = false;
    currentChunkIndex = 0;
    setStatus("O'qish tugadi");
    setProgress(100);
    updateButtons();
    return;
  }

  const utterance = new SpeechSynthesisUtterance(chunks[currentChunkIndex]);
  const selectedVoice = voices[Number(voiceSelect.value)];
  if (selectedVoice) {
    utterance.voice = selectedVoice;
    utterance.lang = selectedVoice.lang;
  } else {
    utterance.lang = "uz-UZ";
  }
  utterance.rate = Number(rateInput.value);
  utterance.pitch = Number(pitchInput.value);

  utterance.onend = () => {
    if (!isSpeaking) return;
    currentChunkIndex += 1;
    setProgress((currentChunkIndex / chunks.length) * 100);
    speakCurrentChunk();
  };

  utterance.onerror = () => {
    isSpeaking = false;
    isPaused = false;
    setStatus("Ovoz chiqarishda xatolik", "error");
    updateButtons();
  };

  window.speechSynthesis.speak(utterance);
};

const startReading = () => {
  const text = bookText.value.trim();
  if (!text || !window.speechSynthesis) return;

  window.speechSynthesis.cancel();
  chunks = splitIntoChunks(text);
  currentChunkIndex = 0;
  isSpeaking = true;
  isPaused = false;
  setStatus("O'qilmoqda");
  setProgress(0);
  updateButtons();
  speakCurrentChunk();
};

const stopReading = () => {
  window.speechSynthesis?.cancel();
  isSpeaking = false;
  isPaused = false;
  currentChunkIndex = 0;
  setStatus(bookText.value.trim() ? "Tayyor" : "Kutilmoqda");
  updateButtons();
};

const handleFile = async (file) => {
  if (!file) return;
  if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
    setStatus("Faqat PDF yuklang", "error");
    return;
  }

  stopReading();
  bookName.textContent = file.name;
  bookName.dataset.loaded = "true";
  bookText.value = "";
  extractedPages = 0;
  pageInfo.textContent = "PDF o'qilmoqda";
  setProgress(0);
  setStatus("Matn ajratilmoqda", "loading");
  updateButtons();

  try {
    const text = await extractPdfText(file);
    if (!text.trim()) {
      throw new Error("PDF ichidan matn topilmadi. Bu skanerlangan rasm bo'lishi mumkin.");
    }

    bookText.value = text;
    pageInfo.textContent = `${extractedPages} sahifa`;
    setStatus("Tayyor");
    setProgress(100);
  } catch (error) {
    bookText.value = "";
    pageInfo.textContent = "0 sahifa";
    setProgress(0);
    setStatus(error.message || "PDF o'qilmadi", "error");
  } finally {
    updateButtons();
  }
};

fileInput.addEventListener("change", (event) => {
  handleFile(event.target.files[0]);
});

dropZone.addEventListener("dragover", (event) => {
  event.preventDefault();
  dropZone.classList.add("drag-over");
});

dropZone.addEventListener("dragleave", () => {
  dropZone.classList.remove("drag-over");
});

dropZone.addEventListener("drop", (event) => {
  event.preventDefault();
  dropZone.classList.remove("drag-over");
  handleFile(event.dataTransfer.files[0]);
});

readBtn.addEventListener("click", startReading);

pauseBtn.addEventListener("click", () => {
  if (!window.speechSynthesis) return;
  if (isPaused) {
    window.speechSynthesis.resume();
    isPaused = false;
    setStatus("O'qilmoqda");
  } else {
    window.speechSynthesis.pause();
    isPaused = true;
    setStatus("Pauzada");
  }
  updateButtons();
});

stopBtn.addEventListener("click", stopReading);

clearBtn.addEventListener("click", () => {
  stopReading();
  fileInput.value = "";
  bookText.value = "";
  bookName.textContent = "Hali PDF yuklanmagan";
  delete bookName.dataset.loaded;
  pageInfo.textContent = "0 sahifa";
  setProgress(0);
  setStatus("Kutilmoqda");
  updateButtons();
});

bookText.addEventListener("input", updateButtons);

rateInput.addEventListener("input", () => {
  rateValue.textContent = `${Number(rateInput.value).toFixed(1)}x`;
});

pitchInput.addEventListener("input", () => {
  pitchValue.textContent = Number(pitchInput.value).toFixed(1);
});

if ("speechSynthesis" in window) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
} else {
  setStatus("Brauzer ovoz API'sini qo'llamaydi", "error");
}

updateButtons();
