const input = document.querySelector("#historyInput");
const errorBox = document.querySelector("#inputError");
const results = document.querySelector("#results");
const importStatus = document.querySelector("#importStatus");

function extractNumber(line) {
  const cleaned = line.trim();
  if (!cleaned) return null;

  const parts = cleaned.split(",");
  const candidate = parts.length > 1 ? parts[parts.length - 1].trim() : cleaned;
  const match = candidate.match(/\d+/);
  if (!match) return null;

  const digits = match[0];
  if (digits.length < 2 || digits.length > 4) return null;
  return digits;
}

function countOccurrences(items) {
  const counts = new Map();
  items.forEach((item) => counts.set(item, (counts.get(item) || 0) + 1));
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

function weightedScores(draws, length) {
  const scores = new Map();
  draws.forEach((draw, index) => {
    const age = draws.length - 1 - index;
    const weight = 1 / (1 + age * 0.15);
    subsequences(draw.number, length).forEach((number) => {
      scores.set(number, (scores.get(number) || 0) + weight);
    });
  });

  return [...scores.entries()]
    .map(([number, score]) => [number, Number(score.toFixed(3))])
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

function buildPrediction(draws, allowRepeat = false) {
  const positionScores = Array.from({ length: 4 }, () => new Map());
  const pairScores = new Map();
  const tripleScores = new Map();
  const transitionScores = new Map();

  draws.forEach((draw, index) => {
    const age = draws.length - 1 - index;
    const weight = 1 / (1 + age * 0.15);
    const padded = draw.number.padStart(4, "0");

    padded.split("").forEach((digit, position) => {
      positionScores[position].set(
        digit,
        (positionScores[position].get(digit) || 0) + weight
      );
    });

    for (let index = 1; index < draws.length; index += 1) {
      const previous = draws[index - 1].number.padStart(4, "0");
      const current = draws[index].number.padStart(4, "0");
      const age = draws.length - 1 - index;
      const weight = 1 / (1 + age * 0.15);

      [2, 3].forEach((length) => {
        const key = previous.slice(-length);
        const value = current.slice(0, length);
        const transitionKey = `${length}:${key}:${value}`;
        transitionScores.set(
          transitionKey,
          (transitionScores.get(transitionKey) || 0) + weight
        );
      });
    }

    subsequences(draw.number, 2).forEach((pair) => {
      pairScores.set(pair, (pairScores.get(pair) || 0) + weight);
    });
    subsequences(draw.number, 3).forEach((triple) => {
      tripleScores.set(triple, (tripleScores.get(triple) || 0) + weight);
    });
  });

  const history = new Set(
    draws
      .map(({ number }) => number)
      .filter((number) => number.length === 4)
  );
  const candidates = [];

  for (let value = 0; value <= 9999; value += 1) {
    const number = String(value).padStart(4, "0");
    if (!allowRepeat && history.has(number)) continue;

    let score = 0;
    number.split("").forEach((digit, position) => {
      score += (positionScores[position].get(digit) || 0) * 0.35;
    });
    subsequences(number, 2).forEach((pair) => {
      score += (pairScores.get(pair) || 0) * 1;
    });
    subsequences(number, 3).forEach((triple) => {
      score += (tripleScores.get(triple) || 0) * 1.8;
    });

    const latest = draws[draws.length - 1].number.padStart(4, "0");
    [2, 3].forEach((length) => {
      const key = latest.slice(-length);
      const prefix = number.slice(0, length);
      score +=
        (transitionScores.get(`${length}:${key}:${prefix}`) || 0) * 1.25;
    });

    candidates.push({ number, score });
  }

  candidates.sort((a, b) => b.score - a.score || a.number.localeCompare(b.number));
  return candidates.slice(0, 5);
}

function backtestFourDigit(draws) {
  let hits = 0;
  let sample = 0;

  for (let index = 5; index < draws.length; index += 1) {
    const actual = draws[index].number;
    if (actual.length !== 4) continue;

    const prediction = buildPrediction(draws.slice(0, index), true)[0];
    if (prediction && prediction.number === actual) hits += 1;
    sample += 1;
  }

  return {
    hits,
    sample,
    rate: sample > 0 ? (hits / sample) * 100 : null,
  };
}

function subsequences(number, length) {
  const values = [];
  for (let index = 0; index <= number.length - length; index += 1) {
    values.push(number.slice(index, index + length));
  }
  return values;
}

function renderList(container, entries) {
  container.innerHTML = "";
  if (!entries.length) {
    container.innerHTML = "<p class=\"subtitle\">ไม่พบข้อมูล</p>";
    return;
  }

  entries.slice(0, 10).forEach(([number, score]) => {
    const row = document.createElement("div");
    row.className = "number-row";
    row.innerHTML = `<strong>${number}</strong><span>${score} คะแนน</span>`;
    container.append(row);
  });
}

function renderTable(draws) {
  const table = document.createElement("table");
  table.innerHTML = `
    <thead><tr><th>ลำดับ</th><th>วันที่/ข้อมูล</th><th>เลขที่อ่านได้</th></tr></thead>
    <tbody>${draws.map((draw, index) => `
      <tr><td>${index + 1}</td><td>${escapeHtml(draw.label)}</td><td>${draw.number}</td></tr>
    `).join("")}</tbody>
  `;
  document.querySelector("#drawTable").replaceChildren(table);
}

function renderPredictions(predictions, twoScores, threeScores) {
  const container = document.querySelector("#predictionAlternatives");
  container.innerHTML = "";

  if (!predictions.length) {
    container.innerHTML = "<p class=\"subtitle\">ไม่พบเลขใหม่ที่คำนวณได้</p>";
    return;
  }

  const topScore = predictions[0].score;
  predictions.forEach((prediction, index) => {
    const percent = topScore > 0 ? (prediction.score / topScore) * 100 : 0;
    const row = document.createElement("div");
    row.className = "alternative-row";
    row.innerHTML = `
      <span class="rank">${index + 1}</span>
      <strong>${prediction.number}</strong>
      <span>${percent.toFixed(1)}%</span>
    `;
    container.append(row);
  });

  document.querySelector("#nextPrediction4").textContent = predictions[0].number;
  document.querySelector("#predictionPercent4").textContent =
    topScore > 0 ? "100.0%" : "0.0%";

  const shortPredictions = [
    ["3", threeScores],
    ["2", twoScores],
  ];
  shortPredictions.forEach(([length, entries]) => {
    const top = entries[0];
    document.querySelector(`#nextPrediction${length}`).textContent =
      top ? top[0] : "-";
    document.querySelector(`#predictionPercent${length}`).textContent =
      top ? "100.0%" : "-";
  });
}

function escapeHtml(value) {
  const element = document.createElement("div");
  element.textContent = value;
  return element.innerHTML;
}

function analyze() {
  errorBox.textContent = "";
  const lines = input.value.split(/\r?\n/);
  const draws = [];
  const invalidLines = [];

  lines.forEach((line, index) => {
    const number = extractNumber(line);
    if (!number) {
      if (line.trim()) invalidLines.push(index + 1);
      return;
    }
    draws.push({ number, label: line.trim() });
  });

  if (!draws.length) {
    errorBox.textContent = "กรุณากรอกอย่างน้อย 1 บรรทัดที่มีเลข 2 ถึง 4 หลัก";
    results.hidden = true;
    return;
  }

  if (invalidLines.length) {
    errorBox.textContent = `ข้ามบรรทัดที่อ่านไม่ได้: ${invalidLines.join(", ")}`;
  }

  const chronologicalDraws = [...draws].reverse();
  const twoScores = weightedScores(chronologicalDraws, 2);
  const threeScores = weightedScores(chronologicalDraws, 3);
  const fourScores = weightedScores(chronologicalDraws, 4);
  const predictions = buildPrediction(chronologicalDraws);
  const backtest = backtestFourDigit(chronologicalDraws);
  const topHistorical = [fourScores, threeScores, twoScores]
    .find((entries) => entries.length > 0)?.[0];

  document.querySelector("#drawCount").textContent = draws.length;
  document.querySelector("#fourDigitCount").textContent = fourScores.length;
  document.querySelector("#topNumber").textContent =
    topHistorical ? topHistorical[0] : "-";
  document.querySelector("#predictionNote").textContent = predictions.length
    ? `คำนวณจาก ${draws.length} งวด โดยตัดเลข 4 หลักที่ออกครบแล้ว และให้น้ำหนักงวดล่าสุดมากกว่า`
    : "ไม่พบข้อมูลที่คำนวณได้";
  document.querySelector("#backtestSample").textContent = backtest.sample;
  document.querySelector("#backtestHitRate").textContent =
    backtest.rate === null ? "-" : `${backtest.rate.toFixed(1)}%`;
  document.querySelector("#backtestStatus").textContent =
    backtest.sample === 0
      ? "ต้องการอย่างน้อย 6 งวด 4 หลัก"
      : `${backtest.hits}/${backtest.sample} ตัวอย่าง`;
  renderPredictions(predictions, twoScores, threeScores);
  renderList(document.querySelector("#twoDigitList"), twoScores);
  renderList(document.querySelector("#threeDigitList"), threeScores);
  renderList(document.querySelector("#fourDigitList"), fourScores);
  renderTable(draws);

  results.hidden = false;
  localStorage.setItem("lotto-history", input.value);
}

function mergeImportedRecords(records) {
  const existing = input.value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const entries = existing.map((line) => {
    const match = line.match(/^(\d{4}-\d{2}-\d{2}),(\d{2,4})$/);
    return match
      ? { date: match[1], number: match[2], source: "manual" }
      : { date: "", number: extractNumber(line), source: "manual" };
  });

  records.forEach((record) => {
    entries.push({
      date: record.date,
      number: record.number,
      source: "sanook",
    });
  });

  const unique = new Map();
  entries.forEach((entry) => {
    if (entry.number) {
      const key = `${entry.date}|${entry.number}`;
      if (!unique.has(key)) unique.set(key, entry);
    }
  });

  const dated = [...unique.values()]
    .filter((entry) => entry.date)
    .sort((a, b) => b.date.localeCompare(a.date));
  const undated = [...unique.values()].filter((entry) => !entry.date);

  input.value = [...dated, ...undated]
    .map((entry) => entry.date ? `${entry.date},${entry.number}` : entry.number)
    .join("\n");
}

async function importSanook() {
  importStatus.textContent = "กำลังโหลดข้อมูล Sanook...";
  errorBox.textContent = "";

  try {
    const { data, live } = await fetchLatestData("lao", "sanook-data.json");

    if (!Array.isArray(data.records) || data.records.length === 0) {
      throw new Error("ไม่พบเลข 4 หลักที่อ่านได้จาก Sanook");
    }

    mergeImportedRecords(data.records);
    const latestDate = getLatestRecordDate(data.records);
    importStatus.textContent = live
      ? `ดึงข้อมูลสด ${data.records.length} งวดจาก Sanook สำเร็จ (งวดล่าสุด ${latestDate})`
      : `เชื่อมต่อข้อมูลสดไม่ได้ ใช้ข้อมูลสำรอง ${data.records.length} งวด (อัปเดต ${formatFetchedAt(data.fetchedAt)}; งวดล่าสุด ${latestDate})`;
    localStorage.setItem("lotto-history", input.value);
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
document.querySelector("#importButton").addEventListener("click", importSanook);
document.querySelector("#clearButton").addEventListener("click", () => {
  input.value = "";
  localStorage.removeItem("lotto-history");
  errorBox.textContent = "";
  results.hidden = true;
  input.focus();
});

input.value = localStorage.getItem("lotto-history") || "";
