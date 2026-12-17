const paths = {
  knight: '<path d="M22 7c-9 0-14 6-14 15l3 13 11 5 11-5 3-13C36 13 31 7 22 7Zm0 0V3m-4 0h8M8 17l14 4 14-4M8 22l14 3 14-3m-14 3v15M12 26l1 6m3-5 1 7m15-8-1 6m-3-5-1 7M19 8l3 13 3-13"/>',
  scroll: '<path d="M10 5h25c3 0 5 2 5 5v4h-8m-22-9a5 5 0 0 0-5 5v4h6M9 9c2 0 2 2 2 4v18m25-26c-3 0-4 2-4 5v13m0 11v1a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-4h20v4a4 4 0 0 0 4 4M16 13h11m-11 5h11m-11 5h6"/><circle cx="32" cy="27" r="4"/><path d="m30 30-2 5 4-2 4 2-2-5"/>',
  crown: '<path d="m5 12 9 8 8-12 8 12 9-8-5 19H10zM10 36h24"/>'
};
export function emblem(name) {
  return `<svg aria-hidden="true" viewBox="0 0 44 44" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">${paths[name]}</svg>`;
}

export function landing() {
  return `<section class="hall">
    <div class="frame" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    <header class="hall-title">
      <h1>圆桌会议</h1>
      <div class="inscription" aria-hidden="true">THE ROUND TABLE</div>
    </header>
    <nav class="entries" aria-label="选择入口">
      <button data-action="open-employees">
        ${emblem("knight")}<span><strong>全部员工</strong><small>添加新员工 · 管理名册</small></span><i></i>
      </button>
      <button data-action="open-tasks">
        ${emblem("scroll")}<span><strong>会议任务</strong><small>发起会议 · 继续已有任务</small></span><i></i>
      </button>
    </nav>
  </section>`;
}

const numerals = ["XII","I","II","III","IV","V","VI","VII","VIII","IX","X","XI"];
export function roundTable(seats, chairId, target, escape) {
  const seatButton = (agent, index) => {
    const chair = agent && agent.id === chairId;
    const num = numerals[index] || index + 1;
    const label = agent ? (chair ? "议长 " : "设为议长 ") + agent.name : "选择空席 " + num;
    const name = agent ? Array.from(agent.name).slice(0, 3).join("") : num;
    return `<button data-action="seat" data-index="${index}" title="${escape(label)}" aria-label="${escape(label)}"
      class="seat${agent ? " occupied" : ""}${chair ? " chair" : ""}${target === index ? " target" : ""}">
      ${chair ? emblem("crown") : ""}<span>${escape(name)}</span></button>`;
  };
  return `<div class="round-table" aria-label="圆桌席位">
    <img src="/lion-table.png" alt="" />
    ${numerals.map((_, i) => seatButton(seats[i], i)).join("")}
  </div>
  ${seats.length > 12 ? `<div class="extra-seats">${seats.slice(12).map((a, i) => seatButton(a, i + 12)).join("")}</div>` : ""}`;
}
