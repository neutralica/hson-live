export function ROUND(value) {
  return Math.round(value);
}

export function DETAIL(value) {
  return value >= 50 ? {active: true, label: "inside"} : {active: false};
}
