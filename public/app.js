// public/app.js

const API = "/api/links";
const CODE_REGEX = /^[A-Za-z0-9]{6,8}$/;

// Load all links at startup
loadLinks();

/* ---------------- LOAD LINKS ---------------- */
async function loadLinks() {
  const res = await fetch(API);
  if (!res.ok) {
    console.error("Failed to load links");
    return;
  }

  const links = await res.json();
  renderLinks(links);
}

/* ---------------- RENDER LINKS IN TABLE ---------------- */
function renderLinks(links) {
  const tbody = document.getElementById("linksBody");
  tbody.innerHTML = "";

  if (!links || links.length === 0) {
    document.getElementById("emptyMsg").classList.remove("hidden");
    return;
  }

  document.getElementById("emptyMsg").classList.add("hidden");

  for (const l of links) {
    const tr = document.createElement("tr");

    tr.innerHTML = `
      <td class="p-2">
        <a href="/code/${l.code}" class="text-blue-600 hover:underline">${l.code}</a>
      </td>

      <td class="p-2">
        <a href="${l.url}" title="${l.url}" target="_blank" class="text-blue-700 underline">
          ${truncate(l.url, 60)}
        </a>
      </td>

      <td class="p-2">${l.clicks}</td>

      <td class="p-2">
        ${l.last_clicked ? new Date(l.last_clicked).toLocaleString() : "—"}
      </td>

      <td class="p-2">
        <button class="deleteBtn bg-red-500 text-white px-2 py-1 rounded" data-code="${l.code}">Delete</button>
        <button class="copyBtn bg-gray-300 px-2 py-1 rounded ml-2" data-code="${l.code}">Copy</button>
      </td>
    `;

    tbody.appendChild(tr);
  }

  // Attach delete handlers
  document.querySelectorAll(".deleteBtn").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      const code = btn.dataset.code;
      if (!confirm(`Delete link: ${code}?`)) return;

      const res = await fetch(`/api/links/${code}`, { method: "DELETE" });
      if (res.status === 204) loadLinks();
      else alert("Delete failed");
    });
  });

  // Attach copy handlers
  document.querySelectorAll(".copyBtn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const shortUrl = `${window.location.origin}/${btn.dataset.code}`;
      navigator.clipboard.writeText(shortUrl);
      btn.textContent = "Copied!";
      setTimeout(() => (btn.textContent = "Copy"), 1500);
    });
  });
}

/* ---------------- FORM SUBMIT ---------------- */
document.getElementById("createForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  const urlField = document.getElementById("url");
  const codeField = document.getElementById("code");
  const msg = document.getElementById("createMsg");
  const urlError = document.getElementById("urlError");
  const codeError = document.getElementById("codeError");

  // Reset error messages
  urlError.classList.add("hidden");
  codeError.classList.add("hidden");
  msg.textContent = "";

  const url = urlField.value.trim();
  const code = codeField.value.trim();

  // Validate URL
  if (!isValidUrl(url)) {
    urlError.textContent = "Please enter a valid http(s) URL.";
    urlError.classList.remove("hidden");
    return;
  }

  // Validate custom code
  if (code && !CODE_REGEX.test(code)) {
    codeError.textContent = "Custom code must be 6-8 alphanumeric characters.";
    codeError.classList.remove("hidden");
    return;
  }

  // Disable button while loading
  const btn = document.getElementById("createBtn");
  btn.disabled = true;
  btn.textContent = "Creating...";

  try {
    const res = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, code: code || undefined }),
    });

    if (res.status === 201) {
      const data = await res.json();
      msg.textContent = `Created: ${data.short}`;
      urlField.value = "";
      codeField.value = "";
      loadLinks();
    } else if (res.status === 409) {
      const error = await res.json();
      codeError.textContent = error.error;
      codeError.classList.remove("hidden");
    } else {
      const error = await res.json();
      alert("Error: " + (error.error || "Something went wrong"));
    }
  } catch (err) {
    alert("Network error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Create";
  }
});

/* ---------------- SEARCH FILTER ---------------- */
document.getElementById("search").addEventListener("input", (e) => {
  const query = e.target.value.toLowerCase();
  const rows = document.querySelectorAll("#linksBody tr");

  rows.forEach((row) => {
    row.style.display = row.textContent.toLowerCase().includes(query) ? "" : "none";
  });
});

/* ---------------- UTIL FUNCTIONS ---------------- */
function truncate(str, n) {
  return str.length > n ? str.slice(0, n - 1) + "…" : str;
}

function isValidUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}
