function check(prefix, digits) {
  const value = (ch) => (ch >= "A" && ch <= "Z" ? ch.charCodeAt(0) - 55 : Number(ch));
  const chars = (prefix + digits).split("");
  const weights = [9, 8, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  chars.forEach((ch, index) => { sum += value(ch) * weights[index]; });
  const rest = 11 - (sum % 11);
  const digit = rest === 11 ? 0 : rest === 10 ? "A" : rest;
  return String(digit);
}
for (const [p, d, want] of [["A", "123456", "7"], ["B", "234567", "1"], ["L", "765432", "7"], ["Z", "123456", "1"]]) {
  console.log(p + d, "->", check(p, d), "expected", want);
}
const seed = String(Date.now()).slice(-6);
console.log("new:", "D" + seed, check("D", seed), "E" + seed, check("E", seed));
