/* =====================================
   NOVA PLAYER — MUSIC ENGINE
===================================== */

const AUDIO = document.getElementById("audio");

/* PASTE YOUR EXISTING YOUTUBE API KEY BELOW */
const YOUTUBE_API_KEY = "AIzaSyAihJsnFBzTvrOe0PZilTAaphdtNJi4Heo";

const API_BASE = "https://api.audius.co/v1";
const APP_NAME = "nova_player";

let tracks = [];
let currentIndex = -1;
let currentView = "discover";
let favorites = JSON.parse(localStorage.getItem("novaFavorites") || "[]");
let localTracks = [];

let isShuffle = false;
let repeatMode = 0;

let youtubePlayer = null;
let youtubeReady = false;
let youtubeApiLoading = false;

const $ = id => document.getElementById(id);

const elements = {
  searchForm: $("searchForm"),
  searchInput: $("searchInput"),
  songList: $("songList"),
  status: $("status"),
  emptyState: $("emptyState"),
  sectionTitle: $("sectionTitle"),
  sectionLabel: $("sectionLabel"),
  displayCount: $("displayCount"),

  currentCover: $("currentCover"),
  currentTitle: $("currentTitle"),
  currentArtist: $("currentArtist"),
  favoriteBtn: $("favoriteBtn"),

  playBtn: $("playBtn"),
  prevBtn: $("prevBtn"),
  nextBtn: $("nextBtn"),
  shuffleBtn: $("shuffleBtn"),
  repeatBtn: $("repeatBtn"),

  progressBar: $("progressBar"),
  currentTime: $("currentTime"),
  duration: $("duration"),
  volumeBar: $("volumeBar"),
  sourceLabel: $("sourceLabel"),

  fullscreenPlayer: $("fullscreenPlayer"),
  fullscreenTitle: $("fullscreenTitle"),
  fullscreenArtist: $("fullscreenArtist"),
  fullscreenSource: $("fullscreenSource"),
  fullscreenImage: $("fullscreenImage"),
  fullscreenPlay: $("fullscreenPlay"),
  fullscreenFavorite: $("fullscreenFavorite"),
  fullscreenPrev: $("fullscreenPrev"),
  fullscreenNext: $("fullscreenNext"),
  fullscreenShuffle: $("fullscreenShuffle"),
  fullCurrentTime: $("fullCurrentTime"),
  fullDuration: $("fullDuration"),
  fullProgressBar: $("fullProgressBar"),
  fullscreenHint: $("fullscreenHint"),

  youtubeStage: $("youtubeStage")
};

/* HELPERS */

function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return "0:00";

  const minutes = Math.floor(seconds / 60);
  const remaining = Math.floor(seconds % 60);

  return `${minutes}:${String(remaining).padStart(2, "0")}`;
}

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function updateStatus(message) {
  elements.status.textContent = message;
}

function saveFavorites() {
  localStorage.setItem("novaFavorites", JSON.stringify(favorites));
}

/* AUDIUS */

async function searchAudius(query) {
  const response = await fetch(
    `${API_BASE}/tracks/search?query=${encodeURIComponent(query)}&app_name=${APP_NAME}`
  );

  if (!response.ok) throw new Error("Audius search failed.");

  const data = await response.json();

  return (data.data || []).map(track => ({
    id: `audius-${track.id}`,
    source: "Audius",
    sourceId: track.id,
    title: track.title || "Unknown track",
    artist: track.user?.name || "Unknown artist",
    artwork: track.artwork?.["480x480"] || track.artwork?.["150x150"] || "",
    duration: track.duration || 0,
    streamUrl: `${API_BASE}/tracks/${track.id}/stream?app_name=${APP_NAME}`
  }));
}

async function loadTrending() {
  updateStatus("Discovering trending music...");

  try {
    const response = await fetch(
      `${API_BASE}/tracks/trending?app_name=${APP_NAME}`
    );

    if (!response.ok) throw new Error("Audius unavailable.");

    const data = await response.json();

    tracks = (data.data || []).map(track => ({
      id: `audius-${track.id}`,
      source: "Audius",
      sourceId: track.id,
      title: track.title || "Unknown track",
      artist: track.user?.name || "Unknown artist",
      artwork: track.artwork?.["480x480"] || "",
      duration: track.duration || 0,
      streamUrl: `${API_BASE}/tracks/${track.id}/stream?app_name=${APP_NAME}`
    }));

    renderTracks();
    updateStatus("Trending music from Audius.");

  } catch (error) {
    console.error(error);
    updateStatus("Search for an artist or upload your own music.");
    elements.emptyState.style.display = "block";
  }
}

/* YOUTUBE SEARCH */

async function searchYouTube(query) {
  if (
    !YOUTUBE_API_KEY ||
    YOUTUBE_API_KEY === "PASTE_YOUR_API_KEY_HERE"
  ) {
    console.warn("Add your YouTube API key in script.js");
    return [];
  }

  const url = new URL("https://www.googleapis.com/youtube/v3/search");

  url.search = new URLSearchParams({
    part: "snippet",
    q: `${query} official music`,
    type: "video",
    videoCategoryId: "10",
    maxResults: "10",
    key: YOUTUBE_API_KEY
  });

  const response = await fetch(url);

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    console.error("YouTube search error:", errorData);
    throw new Error("YouTube search failed.");
  }

  const data = await response.json();

  return (data.items || []).map(item => ({
    id: `youtube-${item.id.videoId}`,
    source: "YouTube",
    sourceId: item.id.videoId,
    title: item.snippet.title,
    artist: item.snippet.channelTitle,
    artwork: item.snippet.thumbnails?.high?.url || "",
    duration: 0
  }));
}

/* SEARCH ALL SOURCES */

async function searchEverywhere(query) {
  updateStatus(`Searching for "${query}"...`);

  elements.emptyState.style.display = "none";
  elements.songList.innerHTML = "";

  const results = await Promise.allSettled([
    searchAudius(query),
    searchYouTube(query)
  ]);

  const combined = [];

  results.forEach(result => {
    if (result.status === "fulfilled") {
      combined.push(...result.value);
    }
  });

  tracks = combined;

  if (!tracks.length) {
    updateStatus("No results found. Try another artist or song.");
    elements.emptyState.style.display = "block";
    elements.displayCount.textContent = "0 tracks";
    return;
  }

  renderTracks();
  updateStatus("Search complete.");
}

/* RENDER SONGS */

function renderTracks() {
  elements.songList.innerHTML = "";

  elements.emptyState.style.display =
    tracks.length ? "none" : "block";

  elements.displayCount.textContent =
    `${tracks.length} tracks`;

  tracks.forEach((track, index) => {
    const row = document.createElement("div");

    row.className = "song-row";
    row.dataset.index = index;

    const cover = track.artwork
      ? `<img class="song-cover" src="${escapeHTML(track.artwork)}" alt="">`
      : `<div class="song-cover"></div>`;

    row.innerHTML = `
      <span class="song-number">${index + 1}</span>
      ${cover}

      <div class="song-info">
        <strong>${escapeHTML(track.title)}</strong>
        <span>${escapeHTML(track.artist)}</span>
      </div>

      <span class="song-provider">${escapeHTML(track.source)}</span>

      <span class="song-duration">
        ${track.duration ? formatTime(track.duration) : "--:--"}
      </span>

      <button class="song-play" aria-label="Play track">
        <i class="fa-solid fa-play"></i>
      </button>
    `;

    row.addEventListener("click", () => playTrack(index));

    elements.songList.appendChild(row);
  });

  updateSongHighlight();
}

function updateSongHighlight() {
  document.querySelectorAll(".song-row").forEach((row, index) => {
    row.classList.toggle(
      "active",
      index === currentIndex
    );
  });
}

/* PLAY TRACK */

function playTrack(index) {
  if (!tracks[index]) return;

  currentIndex = index;

  const track = tracks[index];

  AUDIO.pause();

  if (youtubePlayer && youtubeReady) {
    youtubePlayer.stopVideo();
  }

  elements.youtubeStage.classList.remove("active");

  elements.currentTitle.textContent = track.title;
  elements.currentArtist.textContent = track.artist;

  elements.fullscreenTitle.textContent = track.title;
  elements.fullscreenArtist.textContent = track.artist;

  elements.sourceLabel.textContent = track.source;
  elements.fullscreenSource.textContent = track.source;

  if (track.artwork) {
    elements.currentCover.innerHTML =
      `<img src="${escapeHTML(track.artwork)}" alt="">`;

    elements.fullscreenImage.src = track.artwork;
    elements.fullscreenImage.style.display = "block";
  } else {
    elements.currentCover.innerHTML =
      '<i class="fa-solid fa-music"></i>';

    elements.fullscreenImage.style.display = "none";
  }

  updateFavoriteButtons();
  updateSongHighlight();

  if (track.source === "Audius" || track.source === "Local") {
    closeFullscreen();
    playAudioTrack(track);
  } else if (track.source === "YouTube") {
    playYouTubeTrack(track);
  }
}

function playAudioTrack(track) {
  AUDIO.src = track.streamUrl;
  AUDIO.volume = Number(elements.volumeBar.value);

  AUDIO.play()
    .then(() => updatePlayButtons(true))
    .catch(error => {
      console.error(error);
      updatePlayButtons(false);
      updateStatus("This track could not be played. Try another track.");
    });
}

/* YOUTUBE PLAYBACK */

function playYouTubeTrack(track) {
  openFullscreen();

  elements.youtubeStage.classList.add("active");

  elements.fullscreenHint.textContent =
    "Playing through the official YouTube player.";

  loadYouTubeAPI(() => {
    if (!youtubePlayer) {
      youtubePlayer = new YT.Player("youtubePlayer", {
        width: "100%",
        height: "100%",
        videoId: track.sourceId,

        playerVars: {
          autoplay: 1,
          controls: 1,
          playsinline: 1,
          rel: 0
        },

        events: {
          onReady: event => {
            youtubeReady = true;
            event.target.playVideo();
          },

          onStateChange: event => {
            if (event.data === YT.PlayerState.PLAYING) {
              updatePlayButtons(true);
            }

            if (
              event.data === YT.PlayerState.PAUSED ||
              event.data === YT.PlayerState.ENDED
            ) {
              updatePlayButtons(false);
            }

            if (event.data === YT.PlayerState.ENDED) {
              nextTrack();
            }
          },

          onError: event => {
            console.error("YouTube player error:", event.data);
            elements.fullscreenHint.textContent =
              "This video cannot be embedded. Try another result.";
            updatePlayButtons(false);
          }
        }
      });

    } else {
      youtubePlayer.loadVideoById(track.sourceId);
    }
  });
}

/* LOAD YOUTUBE IFRAME API */

function loadYouTubeAPI(callback) {
  if (window.YT && window.YT.Player) {
    callback();
    return;
  }

  if (youtubeApiLoading) {
    const waitForAPI = setInterval(() => {
      if (window.YT && window.YT.Player) {
        clearInterval(waitForAPI);
        callback();
      }
    }, 100);

    return;
  }

  youtubeApiLoading = true;

  window.onYouTubeIframeAPIReady = () => {
    youtubeApiLoading = false;
    callback();
  };

  const script = document.createElement("script");
  script.src = "https://www.youtube.com/iframe_api";
  script.async = true;

  document.head.appendChild(script);
}

/* PLAY / PAUSE */

function togglePlayback() {
  if (currentIndex < 0) return;

  const track = tracks[currentIndex];

  if (track.source === "YouTube") {
    if (!youtubePlayer || !youtubeReady) return;

    const state = youtubePlayer.getPlayerState();

    if (state === YT.PlayerState.PLAYING) {
      youtubePlayer.pauseVideo();
    } else {
      youtubePlayer.playVideo();
    }

    return;
  }

  if (AUDIO.paused) {
    AUDIO.play().catch(console.error);
  } else {
    AUDIO.pause();
  }
}

function updatePlayButtons(playing) {
  const icon = playing
    ? '<i class="fa-solid fa-pause"></i>'
    : '<i class="fa-solid fa-play"></i>';

  elements.playBtn.innerHTML = icon;
  elements.fullscreenPlay.innerHTML = icon;

  document.body.classList.toggle("is-playing", playing);
}

/* AUDIO EVENTS */

AUDIO.addEventListener("play", () => updatePlayButtons(true));
AUDIO.addEventListener("pause", () => updatePlayButtons(false));

AUDIO.addEventListener("timeupdate", () => {
  const duration = AUDIO.duration || 0;
  const current = AUDIO.currentTime || 0;

  const percentage = duration
    ? (current / duration) * 100
    : 0;

  elements.progressBar.value = percentage;
  elements.fullProgressBar.value = percentage;

  elements.currentTime.textContent = formatTime(current);
  elements.fullCurrentTime.textContent = formatTime(current);
});

AUDIO.addEventListener("loadedmetadata", () => {
  const duration = formatTime(AUDIO.duration);

  elements.duration.textContent = duration;
  elements.fullDuration.textContent = duration;
});

AUDIO.addEventListener("ended", () => {
  if (repeatMode === 2) {
    AUDIO.currentTime = 0;
    AUDIO.play();
  } else {
    nextTrack();
  }
});

/* PROGRESS AND VOLUME */

function seekAudio(value) {
  if (!AUDIO.duration) return;

  AUDIO.currentTime =
    (Number(value) / 100) * AUDIO.duration;
}

elements.progressBar.addEventListener("input", event => {
  seekAudio(event.target.value);
  elements.fullProgressBar.value = event.target.value;
});

elements.fullProgressBar.addEventListener("input", event => {
  seekAudio(event.target.value);
  elements.progressBar.value = event.target.value;
});

elements.volumeBar.addEventListener("input", event => {
  AUDIO.volume = Number(event.target.value);
});

/* NEXT AND PREVIOUS */

function nextTrack() {
  if (!tracks.length) return;

  let nextIndex;

  if (isShuffle) {
    nextIndex = Math.floor(Math.random() * tracks.length);
  } else {
    nextIndex = currentIndex + 1;

    if (nextIndex >= tracks.length) {
      if (repeatMode === 1) {
        nextIndex = 0;
      } else {
        return;
      }
    }
  }

  playTrack(nextIndex);
}

function previousTrack() {
  if (!tracks.length) return;

  if (AUDIO.currentTime > 3) {
    AUDIO.currentTime = 0;
    return;
  }

  const previousIndex =
    currentIndex <= 0
      ? tracks.length - 1
      : currentIndex - 1;

  playTrack(previousIndex);
}

/* SHUFFLE AND REPEAT */

function toggleShuffle() {
  isShuffle = !isShuffle;

  elements.shuffleBtn.classList.toggle("active", isShuffle);
  elements.fullscreenShuffle.classList.toggle("active", isShuffle);
}

function toggleRepeat() {
  repeatMode = (repeatMode + 1) % 3;

  elements.repeatBtn.classList.toggle("active", repeatMode !== 0);

  elements.repeatBtn.title = [
    "Repeat off",
    "Repeat playlist",
    "Repeat current song"
  ][repeatMode];
}

/* FAVOURITES */

function toggleFavorite() {
  if (currentIndex < 0) return;

  const track = tracks[currentIndex];

  const exists = favorites.some(item => item.id === track.id);

  if (exists) {
    favorites = favorites.filter(item => item.id !== track.id);
  } else {
    favorites.push(track);
  }

  saveFavorites();
  updateFavoriteButtons();

  if (currentView === "favorites") {
    showFavorites();
  }
}

function updateFavoriteButtons() {
  if (currentIndex < 0) return;

  const track = tracks[currentIndex];

  const active = favorites.some(item => item.id === track.id);

  const icon = active
    ? '<i class="fa-solid fa-heart"></i>'
    : '<i class="fa-regular fa-heart"></i>';

  elements.favoriteBtn.innerHTML = icon;
  elements.fullscreenFavorite.innerHTML = icon;
}

/* FULLSCREEN */

function openFullscreen() {
  elements.fullscreenPlayer.classList.add("open");
  elements.fullscreenPlayer.setAttribute("aria-hidden", "false");
}

function closeFullscreen() {
  elements.fullscreenPlayer.classList.remove("open");
  elements.fullscreenPlayer.setAttribute("aria-hidden", "true");
}

/* LOCAL MUSIC */

function uploadLocalFiles(files) {
  [...files].forEach(file => {
    if (!file.type.startsWith("audio/")) return;

    localTracks.push({
      id: `local-${Date.now()}-${Math.random()}`,
      source: "Local",
      title: file.name.replace(/\.[^/.]+$/, ""),
      artist: "Your Library",
      artwork: "",
      duration: 0,
      streamUrl: URL.createObjectURL(file)
    });
  });

  if (currentView === "local") {
    showLocalTracks();
  }

  updateStatus(`${localTracks.length} local tracks in your library.`);
}

/* LIBRARY VIEWS */

function setActiveView(view) {
  currentView = view;

  document.querySelectorAll(".nav-item").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.view === view
    );
  });
}

function showFavorites() {
  setActiveView("favorites");

  tracks = favorites;

  elements.sectionTitle.textContent = "Your favourites";
  elements.sectionLabel.textContent = "YOUR LIBRARY";

  currentIndex = -1;
  renderTracks();

  updateStatus(`${favorites.length} favourite tracks.`);
}

function showLocalTracks() {
  setActiveView("local");

  tracks = localTracks;

  elements.sectionTitle.textContent = "Your uploads";
  elements.sectionLabel.textContent = "YOUR MUSIC";

  currentIndex = -1;
  renderTracks();

  updateStatus(`${localTracks.length} uploaded tracks.`);
}

function showAllTracks() {
  setActiveView("all");

  elements.sectionTitle.textContent = "All songs";
  elements.sectionLabel.textContent = "YOUR SOUND UNIVERSE";

  renderTracks();
}

/* SEARCH EVENTS */

elements.searchForm.addEventListener("submit", event => {
  event.preventDefault();

  const query = elements.searchInput.value.trim();

  if (!query) {
    updateStatus("Enter an artist or song name.");
    return;
  }

  setActiveView("discover");

  elements.sectionTitle.textContent = `Results for "${query}"`;
  elements.sectionLabel.textContent = "MUSIC DISCOVERY";

  searchEverywhere(query);
});

/* NAVIGATION */

document.querySelectorAll(".nav-item").forEach(button => {
  button.addEventListener("click", () => {
    const view = button.dataset.view;

    if (view === "favorites") {
      showFavorites();
    } else if (view === "local") {
      showLocalTracks();
    } else if (view === "all") {
      showAllTracks();
    } else {
      setActiveView("discover");
      loadTrending();
    }
  });
});

/* BUTTON EVENTS */

elements.playBtn.addEventListener("click", togglePlayback);
elements.fullscreenPlay.addEventListener("click", togglePlayback);

elements.nextBtn.addEventListener("click", nextTrack);
elements.fullscreenNext.addEventListener("click", nextTrack);

elements.prevBtn.addEventListener("click", previousTrack);
elements.fullscreenPrev.addEventListener("click", previousTrack);

elements.shuffleBtn.addEventListener("click", toggleShuffle);
elements.fullscreenShuffle.addEventListener("click", toggleShuffle);

elements.repeatBtn.addEventListener("click", toggleRepeat);

elements.favoriteBtn.addEventListener("click", toggleFavorite);
elements.fullscreenFavorite.addEventListener("click", toggleFavorite);

$("expandBtn").addEventListener("click", openFullscreen);
$("closeFullscreen").addEventListener("click", closeFullscreen);

$("discoverBtn").addEventListener("click", () => {
  elements.searchInput.focus();
});

$("uploadBtn").addEventListener("click", () => {
  $("localFiles").click();
});

$("uploadTopBtn").addEventListener("click", () => {
  $("localFiles").click();
});

$("localFiles").addEventListener("change", event => {
  uploadLocalFiles(event.target.files);
  event.target.value = "";
});

/* KEYBOARD CONTROLS */

document.addEventListener("keydown", event => {
  const tag = document.activeElement.tagName;

  if (tag === "INPUT" || tag === "TEXTAREA") return;

  if (event.code === "Space") {
    event.preventDefault();
    togglePlayback();
  }

  if (event.code === "Escape") {
    closeFullscreen();
  }

  if (event.code === "ArrowRight") {
    nextTrack();
  }

  if (event.code === "ArrowLeft") {
    previousTrack();
  }
});

/* INITIALIZE */

AUDIO.volume = 0.8;
elements.emptyState.style.display = "none";

loadTrending();