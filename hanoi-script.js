const input = document.querySelector("#historyInput");
const errorBox = document.querySelector("#inputError");
const results = document.querySelector("#results");
const importStatus = document.querySelector("#importStatus");

function parseLine(line) {
  const cleaned = line.trim();
  if (!cleaned) return null;

  const parts = cleaned.split(",").map((part) => part.trim());
  const date = parts.length >= 3 && /^\d{4}-\d{2}-\d{2}$/.test(parts[0])
    ? parts.shift()
    : "";

  if (parts.length < 2) return null;
  const top = parts[0].match(/\d{3}/)?.[0];
  const bottom = parts[1].match(/\d{2}/)?.[0];

  return top && bottom ? { date, top, bottom } : null;
}

function subsequences(number, length) {
  const values = [];
  for (let index = 0; index <= number.length - length; index += 1) {
    values.push(number.slice(index, index + length));
  }
  return values;
}

function addWeighted(map, key, weight) {
  map.set(key, (map.get(key) || 0) + weight);
}

function buildCandidateScores(draws, field, length) {
  const positionScores = Array.from({ length }, () => new Map());
  const pairScores = new Map();
  const exactScores = new Map();
  const transitionScores = new Map();

  draws.forEach((draw, index) => {
    const value = draw[field];
    const age = draws.length - 1 - index;
    const weight = 1 / (1 + age * 0.12);

    value.split("").forEach((digit, position) => {
      addWeighted(positionScores[position], digit, weight);
    });
    subsequences(value, 2).forEach((pair) => {
      addWeighted(pairScores, pair, weight);
    });
    addWeighted(exactScores, value, weight * 2);

    if (index > 0) {
      const previous = draws[index - 1][field];
      const key = `${previous.slice(-2)}:${value.slice(0, 2)}`;
      addWeighted(transitionScores, key, weight);
    }
  });

  const candidates = [];
  const limit = length === 3 ? 999 : 99;
  const latest = draws[draws.length - 1][field];

  for (let value = 0; value <= limit; value += 1) {
    const number = String(value).padStart(length, "0");
    let score = 0;

    number.split("").forEach((digit, position) => {
      score += (positionScores[position].get(digit) || 0) * 0.45;
    });
    subsequences(number, 2).forEach((pair) => {
      score += (pairScores.get(pair) || 0) * 1;
    });
    score += (exactScores.get(number) || 0) * 1.8;
    score +=
      (transitionScores.get(`${latest.slice(-2)}:${number.slice(0, 2)}`) || 0)
      * 1.25;

    candidates.push({ number, score });
  }

  candidates.sort((a, b) => b.score - a.score || a.number.localeCompare(b.number));
  return candidates;
}

function buildOneDigitScores(draws) {
  const topScores = new Map();
  const bottomScores = new Map();

  draws.forEach((draw, index) => {
    const age = draws.length - 1 - index;
    const weight = 1 / (1 + age * 0.12);
    addWeighted(topScores, draw.top.slice(-1), weight);
    addWeighted(bottomScores, draw.bottom.slice(-1), weight);
  });

  const candidates = [];
  for (let value = 0; value <= 9; value += 1) {
    const number = String(value);
    const score =
      (topScores.get(number) || 0) +
      (bottomScores.get(number) || 0);
    candidates.push({ number, score });
  }

  candidates.sort((a, b) => b.score - a.score || a.number.localeCompare(b.number));
  return candidates;
}

function backtest(draws) {
  const minimumTraining = 30;
  const result = {
    sample: 0,
    topHit: 0,
    bottomHit: 0,
    topFiveHit: 0,
    bottomFiveHit: 0,
    oneTopThreeHit: 0,
  };

  for (let index = minimumTraining; index < draws.length; index += 1) {
    const training = draws.slice(0, index);
    const actual = draws[index];
    const topCandidates = buildCandidateScores(training, "top", 3);
    const bottomCandidates = buildCandidateScores(training, "bottom", 2);
    const oneCandidates = buildOneDigitScores(training);

    result.sample += 1;
    if (topCandidates[0].number === actual.top) result.topHit += 1;
    if (bottomCandidates[0].number === actual.bottom) result.bottomHit += 1;
    if (topCandidates.slice(0, 5).some((item) => item.number === actual.top)) {
      result.topFiveHit += 1;
    }
    if (bottomCandidates.slice(0, 5).some((item) => item.number === actual.bottom)) {
      result.bottomFiveHit += 1;
    }
    const oneActual = [actual.top.slice(-1), actual.bottom.slice(-1)];
    if (oneCandidates.slice(0, 3).some((item) => oneActual.includes(item.number))) {
      result.oneTopThreeHit += 1;
    }
  }

  return result;
}

function percentOfTop(entries) {
  const top = entries[0]?.score || 0;
  return top > 0 ? (entries[0].score / top) * 100 : 0;
}

function renderAlternatives(container, entries) {
  container.innerHTML = "";
  const topScore = entries[0]?.score || 0;

  entries.slice(0, 5).forEach((entry, index) => {
    const row = document.createElement("div");
    row.className = "number-row";
    const percent = topScore > 0 ? (entry.score / topScore) * 100 : 0;
    row.innerHTML =
      `<strong>${index + 1}. ${entry.number}</strong>` +
      `<span>${percent.toFixed(1)}%</span>`;
    container.append(row);
  });
}

function renderTable(draws) {
  const table = document.createElement("table");
  table.innerHTML = `
    <thead><tr><th>ลำดับ</th><th>วันที่</th><th>3 ตัวบน</th><th>2 ตัวล่าง</th></tr></thead>
    <tbody>${draws.map((draw, index) => `
      <tr><td>${index + 1}</td><td>${draw.date || "-"}</td><td>${draw.top}</td><td>${draw.bottom}</td></tr>
    `).join("")}</tbody>
  `;
  document.querySelector("#drawTable").replaceChildren(table);
}

function analyze() {
  errorBox.textContent = "";
  const draws = [];
  const invalidLines = [];

  input.value.split(/\r?\n/).forEach((line, index) => {
    const record = parseLine(line);
    if (record) draws.push(record);
    else if (line.trim()) invalidLines.push(index + 1);
  });

  if (!draws.length) {
    errorBox.textContent = "กรุณากรอกอย่างน้อย 1 งวดที่มี 3 ตัวบนและ 2 ตัวล่าง";
    results.hidden = true;
    return;
  }

  if (invalidLines.length) {
    errorBox.textContent = `ข้ามบรรทัดที่อ่านไม่ได้: ${invalidLines.join(", ")}`;
  }

  const chronologicalDraws = [...draws].reverse();
  const topCandidates = buildCandidateScores(chronologicalDraws, "top", 3);
  const bottomCandidates = buildCandidateScores(chronologicalDraws, "bottom", 2);
  const oneCandidates = buildOneDigitScores(chronologicalDraws);
  const quality = backtest(chronologicalDraws);

  document.querySelector("#predictionTop").textContent = topCandidates[0].number;
  document.querySelector("#predictionBottom").textContent = bottomCandidates[0].number;
  document.querySelector("#predictionOne").textContent = oneCandidates[0].number;
  document.querySelector("#predictionTopPercent").textContent =
    `${percentOfTop(topCandidates).toFixed(1)}%`;
  document.querySelector("#predictionBottomPercent").textContent =
    `${percentOfTop(bottomCandidates).toFixed(1)}%`;
  document.querySelector("#predictionOnePercent").textContent =
    `${percentOfTop(oneCandidates).toFixed(1)}%`;
  document.querySelector("#predictionNote").textContent =
    `คำนวณจาก ${draws.length} งวด โดยแยกสถิติ 3 ตัวบนกับ 2 ตัวล่าง`;

  document.querySelector("#backtestSample").textContent = quality.sample;
  document.querySelector("#topHitRate").textContent =
    quality.sample ? `${(quality.topHit / quality.sample * 100).toFixed(1)}%` : "-";
  document.querySelector("#bottomHitRate").textContent =
    quality.sample ? `${(quality.bottomHit / quality.sample * 100).toFixed(1)}%` : "-";
  document.querySelector("#topFiveHitRate").textContent =
    quality.sample ? `${(quality.topFiveHit / quality.sample * 100).toFixed(1)}%` : "-";
  document.querySelector("#bottomFiveHitRate").textContent =
    quality.sample ? `${(quality.bottomFiveHit / quality.sample * 100).toFixed(1)}%` : "-";
  document.querySelector("#oneTopThreeHitRate").textContent =
    quality.sample ? `${(quality.oneTopThreeHit / quality.sample * 100).toFixed(1)}%` : "-";

  renderAlternatives(document.querySelector("#topAlternatives"), topCandidates);
  renderAlternatives(document.querySelector("#bottomAlternatives"), bottomCandidates);
  renderAlternatives(document.querySelector("#oneAlternatives"), oneCandidates);
  renderTable(draws);

  results.hidden = false;
  localStorage.setItem("hanoi-history", input.value);
}

function mergeImportedRecords(records) {
  const existing = input.value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const entries = existing
    .map(parseLine)
    .filter(Boolean);

  records.forEach((record) => {
    entries.push({
      date: record.date,
      top: record.top,
      bottom: record.bottom,
    });
  });

  const unique = new Map();
  entries.forEach((entry) => {
    unique.set(`${entry.date}|${entry.top}|${entry.bottom}`, entry);
  });

  input.value = [...unique.values()]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((entry) => `${entry.date},${entry.top},${entry.bottom}`)
    .join("\n");
}

async function importHanoi() {
  importStatus.textContent = "กำลังโหลดข้อมูลย้อนหลัง...";
  errorBox.textContent = "";

  try {
    const { data, live } = await fetchLatestData("hanoi", "hanoi-data.json");

    if (!Array.isArray(data.records) || data.records.length === 0) {
      throw new Error("ไม่พบข้อมูลหวยฮานอย");
    }

    mergeImportedRecords(data.records);
    const latestDate = getLatestRecordDate(data.records);
    importStatus.textContent = live
      ? `ดึงข้อมูลสด ${data.records.length} งวดจาก exphuay.com สำเร็จ (งวดล่าสุด ${latestDate})`
      : `เชื่อมต่อข้อมูลสดไม่ได้ ใช้ข้อมูลสำรอง ${data.records.length} งวด (อัปเดต ${formatFetchedAt(data.fetchedAt)}; งวดล่าสุด ${latestDate})`;
    localStorage.setItem("hanoi-history", input.value);
    analyze();
  } catch (error) {
    importStatus.textContent = "";
    errorBox.textContent = error.message;
  }

}

async function fetchLatestData(source, fallbackUrl) {
  let liveError;
  try {
    return {
      data: await fetchJson(`fetch-live.php?source=${source}&ts=${Date.now()}`),
      live: true,
    };
  } catch (error) {
    liveError = error;
  }

  try {
    return {
      data: await fetchJson(`${fallbackUrl}?ts=${Date.now()}`),
      live: false,
    };
  } catch (fallbackError) {
    throw new Error(
      `ดึงข้อมูลสดไม่สำเร็จ (${liveError.message}) และโหลดข้อมูลสำรองไม่สำเร็จ (${fallbackError.message})`
    );
  }
}

function getLatestRecordDate(records) {
  return records
    .map((record) => record.date)
    .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date || ""))
    .sort()
    .pop() || "-";
}

function formatFetchedAt(value) {
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp)
    ? "ไม่ทราบเวลา"
    : new Date(timestamp).toLocaleString("th-TH");
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
  });
  const text = await response.text();

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error("เซิร์ฟเวอร์ไม่ได้ตอบกลับ JSON");
  }
}

document.querySelector("#analyzeButton").addEventListener("click", analyze);
document.querySelector("#importButton").addEventListener("click", importHanoi);
document.querySelector("#clearButton").addEventListener("click", () => {
  input.value = "";
  localStorage.removeItem("hanoi-history");
  errorBox.textContent = "";
  results.hidden = true;
  input.focus();
});

input.value = localStorage.getItem("hanoi-history") || "";
