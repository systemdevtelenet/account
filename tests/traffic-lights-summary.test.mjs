import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const filename = path.resolve("src/features/accounts/TrafficLightsPage.tsx");
const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
});

// Exercise the actual page calculations and event handlers with an isolated
// roster. Hook state is retained across renders; effects never access a network.
function createPage(entries = [], today = "2026-12-28T04:00:00Z") {
  const employees = [1, 2].map((id) => ({
    id, employeeCode: `E${id}`, employeeName: `Employee ${id}`,
    position: "Agent", department: "Operations", site: "Cebu", hireDate: "2026-01-01", status: "Active",
  }));
  const data = { accountId: 1, accountName: "BF", month: "2026-12", employees, entries };
  const states = [];
  let cursor = 0;
  const savedRequests = [];
  const jsx = (type, props) => ({ type, props: props ?? {} });
  const loadedModule = { exports: {} };
  class ReportingDate extends Date {
    constructor(...args) { super(...(args.length ? args : [today])); }
  }
  const context = {
    module: loadedModule, exports: loadedModule.exports, Date: ReportingDate, Intl, Map, Set,
    document: { body: {} }, window: { innerWidth: 1200, innerHeight: 800 },
    fetch: async (_url, options) => {
      const request = JSON.parse(options.body);
      savedRequests.push(request);
      return { ok: true, json: async () => ({ entries: request.entries }) };
    },
    require: (specifier) => {
      if (specifier === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (specifier === "react") return {
        useState(initial) {
          const index = cursor++;
          if (!(index in states)) states[index] = index === 1 ? data : typeof initial === "function" ? initial() : initial;
          return [states[index], (update) => { states[index] = typeof update === "function" ? update(states[index]) : update; }];
        },
        useMemo: (fn) => fn(), useCallback: (fn) => fn, useEffect() {},
      };
      if (specifier === "react-dom") return { createPortal: (children) => children };
      if (specifier.endsWith("useDashboardTheme")) return { default: () => false };
      if (specifier.endsWith("useAccountSidebar")) return { default: () => ({ collapsed: false, mobileOpen: false }) };
      if (specifier.endsWith("FeedbackProvider")) return { useFeedback: () => () => {} };
      if (specifier.endsWith("useLiveWorkforceResource")) return { refreshClientDataResources() {} };
      return new Proxy({ default: () => null }, { get: (object, key) => key in object ? object[key] : () => null });
    },
  };
  vm.runInNewContext(outputText, context, { filename });
  const render = () => { cursor = 0; return loadedModule.exports.default({ accountCode: "BF" }); };
  return { render, savedRequests };
}

function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== "object") return [];
  return [tree, ...nodes(tree.props?.children)];
}

function text(tree) {
  if (Array.isArray(tree)) return tree.map(text).join("");
  return tree && typeof tree === "object" ? text(tree.props?.children) : String(tree ?? "");
}

function counts(page) {
  const cards = nodes(page.render()).filter((node) => node.type === "article" && node.props.className?.includes("traffic-summary-card"));
  return Object.fromEntries(cards.map((card) => {
    const children = nodes(card);
    return [text(children.find((node) => node.type === "span")), Number(text(children.find((node) => node.type === "strong")))];
  }));
}

function updateStatus(page, date, value) {
  const cell = nodes(page.render()).find((node) => node.props.className === "traffic-select-trigger" && node.props["aria-label"]?.startsWith("Employee 1 status") && node.props["aria-label"].includes(date));
  assert.ok(cell, `Missing status cell for ${date}`);
  cell.props.onClick({ currentTarget: { getBoundingClientRect: () => ({ width: 120, top: 100, bottom: 130, left: 100 }) } });
  const option = nodes(page.render()).find((node) => node.props.role === "option" && text(node) === value);
  assert.ok(option, `Missing status option ${value}`);
  option.props.onClick();
}

test("KPI totals reflect an edited earlier Friday before and after saving", async () => {
  const page = createPage();
  assert.equal(counts(page).Okay, 0);
  updateStatus(page, "Dec 18", "Okay");
  assert.equal(counts(page).Okay, 1);
  assert.equal(counts(page).None, 7);
  const save = nodes(page.render()).find((node) => node.props.className === "traffic-save-changes");
  save.props.onClick();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(page.savedRequests.length, 1);
  assert.equal(counts(page).Okay, 1);
  assert.equal(counts(page).None, 7);
});

test("saved statuses count even when the latest Friday has no assessment", () => {
  const page = createPage([{ employee_id: 1, assessment_date: "2026-12-18", value: "Shaky", remarks: "" }]);
  assert.equal(counts(page).Shaky, 1);
  assert.equal(counts(page).None, 7);
});

test("updates on the latest editable Friday already reach the summary", () => {
  const page = createPage();
  updateStatus(page, "Dec 25", "Shaky");
  assert.equal(counts(page).Shaky, 1);
  assert.equal(counts(page).None, 7);
});

test("Okay and Shaky on the first Friday are both counted", () => {
  const page = createPage([
    { employee_id: 1, assessment_date: "2026-12-04", value: "Okay", remarks: "" },
    { employee_id: 2, assessment_date: "2026-12-04", value: "Shaky", remarks: "" },
  ]);
  assert.equal(counts(page).Okay, 1);
  assert.equal(counts(page).Shaky, 1);
  assert.equal(counts(page).None, 6);
});

test("monthly totals include each weekly assessment rather than only the latest status", () => {
  const page = createPage([
    { employee_id: 1, assessment_date: "2026-12-18", value: "Shaky", remarks: "" },
    { employee_id: 1, assessment_date: "2026-12-04", value: "Okay", remarks: "" },
    { employee_id: 2, assessment_date: "2026-12-04", value: "Resigned", remarks: "" },
  ]);
  assert.equal(counts(page).Okay, 1);
  assert.equal(counts(page).Shaky, 1);
  assert.equal(counts(page).Resigned, 1);
  assert.equal(counts(page).Employees, 2);
  assert.equal(Object.entries(counts(page)).filter(([key]) => key !== "Employees").reduce((total, [, value]) => total + value, 0), 8);
});

test("an explicit None counts for its own week without erasing earlier assessments", () => {
  const page = createPage([
    { employee_id: 1, assessment_date: "2026-12-04", value: "Okay", remarks: "" },
    { employee_id: 1, assessment_date: "2026-12-11", value: "None", remarks: "" },
  ]);
  assert.equal(counts(page).Okay, 1);
  assert.equal(counts(page).None, 7);
});

test("future weeks, other months, and employees outside the roster are excluded", () => {
  const page = createPage([
    { employee_id: 1, assessment_date: "2026-12-04", value: "Shaky", remarks: "" },
    { employee_id: 1, assessment_date: "2026-12-18", value: "Okay", remarks: "" },
    { employee_id: 1, assessment_date: "2026-11-27", value: "Okay", remarks: "" },
    { employee_id: 99, assessment_date: "2026-12-04", value: "Okay", remarks: "" },
  ], "2026-12-07T04:00:00Z");
  assert.equal(counts(page).Okay, 0);
  assert.equal(counts(page).Shaky, 1);
  // Both Dec 4 and this week's Dec 11 can be edited; later Fridays cannot.
  assert.equal(counts(page).None, 3);
});

test("bulk updates refresh monthly totals for every affected employee", () => {
  const page = createPage();
  const bulk = nodes(page.render()).find((node) => node.type === "button" && text(node).includes("Bulk update"));
  bulk.props.onClick();
  const stage = nodes(page.render()).find((node) => node.type === "button" && text(node) === "Stage updates");
  stage.props.onClick();
  assert.equal(counts(page).Okay, 2);
  assert.equal(counts(page).None, 6);
});

test("the status filter matches assessments anywhere in the selected month", () => {
  const page = createPage([{ employee_id: 1, assessment_date: "2026-12-04", value: "Shaky", remarks: "" }]);
  const filter = nodes(page.render()).find((node) => node.props["aria-label"] === "Filter employees by status this month");
  filter.props.onClick({ currentTarget: { getBoundingClientRect: () => ({ width: 120, top: 100, bottom: 130, left: 100 }) } });
  const option = nodes(page.render()).find((node) => node.props.role === "option" && text(node) === "Shaky");
  option.props.onClick();
  const visibleNames = nodes(page.render()).filter((node) => node.props.className === "traffic-employee-name").map(text);
  assert.deepEqual(visibleNames, ["Employee 1"]);
});
