"use strict";

const REQUIRED_COLUMNS = ["Actual", "DecisionTree", "RandomForest", "NaiveBayes"];
const MODELS = [
  { name: "Decision Tree", column: "DecisionTree" },
  { name: "Random Forest", column: "RandomForest" },
  { name: "Naive Bayes", column: "NaiveBayes" }
];

const fileInput = document.querySelector("#csv-file");
const statusMessage = document.querySelector("#status-message");
const resultsSection = document.querySelector("#results-section");
const resultsBody = document.querySelector("#results-body");
const matricesContainer = document.querySelector("#matrices");

fileInput.addEventListener("change", async () => {
  statusMessage.textContent = "";
  const file = fileInput.files && fileInput.files[0];
  if (!file) return;

  try {
    const text = await file.text();
    const rows = parseCsv(text);
    const dataset = validateDataset(rows);
    const classes = getClasses(dataset);
    const results = MODELS.map((model) => calculateMetrics(dataset, getClasses(dataset, ["Actual", model.column]), model));
    displayResults(dataset.length, classes, results);
  } catch (error) {
    clearResults();
    statusMessage.textContent = error instanceof Error ? error.message : "The CSV could not be read.";
  }
});

document.querySelector("#clear-button").addEventListener("click", () => {
  fileInput.value = "";
  statusMessage.textContent = "";
  clearResults();
  fileInput.focus();
});

document.querySelector("#download-button").addEventListener("click", downloadResults);

function parseCsv(text) {
  if (!text.trim()) throw new Error("The selected CSV file is empty.");

  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;
  let afterQuote = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (inQuotes) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          inQuotes = false;
          afterQuote = true;
        }
      } else {
        cell += character;
      }
      continue;
    }

    if (afterQuote && character !== "," && character !== "\r" && character !== "\n") {
      throw new Error(`Invalid CSV formatting near character ${index + 1}.`);
    }

    if (character === '"') {
      if (cell.length !== 0 || afterQuote) {
        throw new Error(`Invalid CSV formatting near character ${index + 1}.`);
      }
      inQuotes = true;
      continue;
    }

    if (character === ",") {
      row.push(cell);
      cell = "";
      afterQuote = false;
      continue;
    }

    if (character === "\r" || character === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      afterQuote = false;
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      continue;
    }

    cell += character;
  }

  if (inQuotes) throw new Error("The CSV contains a field with an unclosed quotation mark.");
  if (cell.length > 0 || row.length > 0 || afterQuote) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function validateDataset(rows) {
  if (rows.length === 0) throw new Error("The CSV file does not contain a header row.");

  const headers = rows[0].slice();
  headers[0] = headers[0].replace(/^\uFEFF/, "");
  const missingColumns = REQUIRED_COLUMNS.filter((column) => !headers.includes(column));
  if (missingColumns.length > 0) {
    throw new Error(`Missing required column${missingColumns.length > 1 ? "s" : ""}: ${missingColumns.join(", ")}.`);
  }

  const duplicateColumns = REQUIRED_COLUMNS.filter((column) => headers.filter((header) => header === column).length > 1);
  if (duplicateColumns.length > 0) {
    throw new Error(`Required column${duplicateColumns.length > 1 ? "s are" : " is"} duplicated: ${duplicateColumns.join(", ")}.`);
  }

  const indexes = Object.fromEntries(REQUIRED_COLUMNS.map((column) => [column, headers.indexOf(column)]));
  const dataset = [];

  for (let index = 1; index < rows.length; index += 1) {
    const values = rows[index];
    if (values.every((value) => value.trim() === "")) continue;
    const rowNumber = index + 1;
    if (values.length !== headers.length) {
      throw new Error(`Row ${rowNumber} has ${values.length} fields; the header has ${headers.length}. Check for missing or extra CSV values.`);
    }

    const example = {};
    for (const column of REQUIRED_COLUMNS) {
      const label = values[indexes[column]].trim();
      if (!label) throw new Error(`Row ${rowNumber} has an empty label in the "${column}" column.`);
      example[column] = label;
    }
    dataset.push(example);
  }

  if (dataset.length === 0) throw new Error("The CSV has headers but no usable test examples.");
  return dataset;
}

function getClasses(dataset, columns = REQUIRED_COLUMNS) {
  const labels = new Set();
  for (const example of dataset) {
    for (const column of columns) labels.add(example[column]);
  }
  return Array.from(labels).sort((left, right) => left.localeCompare(right));
}

function calculateMetrics(dataset, classes, model) {
  let correct = 0;
  const matrix = classes.map(() => classes.map(() => 0));
  const classIndex = new Map(classes.map((label, index) => [label, index]));

  for (const example of dataset) {
    const actual = example.Actual;
    const predicted = example[model.column];
    if (actual === predicted) correct += 1;
    matrix[classIndex.get(actual)][classIndex.get(predicted)] += 1;
  }

  let precisionTotal = 0;
  let recallTotal = 0;
  let f1Total = 0;

  for (let index = 0; index < classes.length; index += 1) {
    const truePositives = matrix[index][index];
    const predictedCount = matrix.reduce((sum, row) => sum + row[index], 0);
    const actualCount = matrix[index].reduce((sum, count) => sum + count, 0);
    const precision = predictedCount === 0 ? 0 : truePositives / predictedCount;
    const recall = actualCount === 0 ? 0 : truePositives / actualCount;
    const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
    precisionTotal += precision;
    recallTotal += recall;
    f1Total += f1;
  }

  return {
    name: model.name,
    accuracy: correct / dataset.length,
    precision: precisionTotal / classes.length,
    recall: recallTotal / classes.length,
    f1: f1Total / classes.length,
    classes,
    matrix
  };
}

function displayResults(exampleCount, classes, results) {
  document.querySelector("#example-count").textContent = String(exampleCount);
  document.querySelector("#class-list").textContent = classes.join(", ");
  resultsBody.replaceChildren();

  for (const result of results) {
    const row = document.createElement("tr");
    const nameCell = document.createElement("th");
    nameCell.scope = "row";
    nameCell.className = "algorithm-name";
    nameCell.textContent = result.name;
    row.append(nameCell);

    for (const score of [result.accuracy, result.precision, result.recall, result.f1]) {
      const cell = document.createElement("td");
      cell.textContent = formatPercent(score);
      row.append(cell);
    }
    resultsBody.append(row);
  }

  renderMatrices(results);
  resultsSection.hidden = false;
}

function renderMatrices(results) {
  matricesContainer.replaceChildren();

  for (const result of results) {
    const modelClasses = result.classes;
    const card = document.createElement("article");
    card.className = "matrix-card";
    const title = document.createElement("h3");
    title.textContent = result.name;
    card.append(title);

    const scroll = document.createElement("div");
    scroll.className = "matrix-scroll";
    const table = document.createElement("table");
    table.className = "matrix-table";
    const caption = document.createElement("caption");
    caption.textContent = "Confusion matrix — actual labels by predicted labels";
    table.append(caption);

    const head = document.createElement("thead");
    const headerRow = document.createElement("tr");
    const corner = document.createElement("th");
    corner.className = "axis-head";
    corner.scope = "col";
    corner.textContent = "Actual \\ Predicted";
    headerRow.append(corner);
    for (const label of modelClasses) {
      const heading = document.createElement("th");
      heading.scope = "col";
      heading.textContent = label;
      headerRow.append(heading);
    }
    head.append(headerRow);
    table.append(head);

    const body = document.createElement("tbody");
    for (let rowIndex = 0; rowIndex < modelClasses.length; rowIndex += 1) {
      const row = document.createElement("tr");
      const heading = document.createElement("th");
      heading.scope = "row";
      heading.textContent = modelClasses[rowIndex];
      row.append(heading);
      for (const count of result.matrix[rowIndex]) {
        const cell = document.createElement("td");
        cell.textContent = String(count);
        row.append(cell);
      }
      body.append(row);
    }
    table.append(body);
    scroll.append(table);
    card.append(scroll);
    matricesContainer.append(card);
  }
}

function downloadResults() {
  const rows = [
    ["Algorithm", "Accuracy", "Precision", "Recall", "F1-score"],
    ...Array.from(resultsBody.rows, (row) => Array.from(row.cells, (cell) => cell.textContent))
  ];
  const csv = rows.map((row) => row.map(escapeCsv).join(",")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "model-evaluation-results.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeCsv(value) {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function formatPercent(value) {
  return `${(value * 100).toFixed(2)}%`;
}

function clearResults() {
  resultsBody.replaceChildren();
  matricesContainer.replaceChildren();
  resultsSection.hidden = true;
}
