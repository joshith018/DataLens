const API_BASE = "http://127.0.0.1:8000/api";

async function handleResponse(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof data.detail === "string"
        ? data.detail
        : JSON.stringify(data.detail || data) || `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data;
}

export function listDatasets(search = "") {
  const query = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
  return fetch(`${API_BASE}/datasets${query}`).then(handleResponse);
}

export function getDataset(datasetId) {
  return fetch(`${API_BASE}/datasets/${datasetId}`).then(handleResponse);
}

export function createDataset({ file, name, notes = "", previousDatasetId = null, autoLinkPrevious = true }) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("name", name);
  if (notes) formData.append("notes", notes);
  if (previousDatasetId !== null && previousDatasetId !== "") {
    formData.append("previous_dataset_id", String(previousDatasetId));
  }
  formData.append("auto_link_previous", String(autoLinkPrevious));

  return fetch(`${API_BASE}/datasets`, {
    method: "POST",
    body: formData,
  }).then(handleResponse);
}

export function updateDataset(datasetId, payload) {
  return fetch(`${API_BASE}/datasets/${datasetId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }).then(handleResponse);
}

export function deleteDataset(datasetId) {
  return fetch(`${API_BASE}/datasets/${datasetId}`, {
    method: "DELETE",
  }).then(handleResponse);
}

export function compareDatasets(datasetId, previousId = null) {
  const query =
    previousId !== null && previousId !== ""
      ? `?previous_id=${encodeURIComponent(previousId)}`
      : "";
  return fetch(`${API_BASE}/datasets/${datasetId}/compare${query}`).then(handleResponse);
}

export function listSessions(datasetId) {
  return fetch(`${API_BASE}/datasets/${datasetId}/sessions`).then(handleResponse);
}

export function createSession(datasetId, payload) {
  return fetch(`${API_BASE}/datasets/${datasetId}/sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }).then(handleResponse);
}

export function deleteSession(sessionId) {
  return fetch(`${API_BASE}/sessions/${sessionId}`, {
    method: "DELETE",
  }).then(handleResponse);
}