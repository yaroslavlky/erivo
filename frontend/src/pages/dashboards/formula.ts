export const formulaVariables = [
	"events", "logs", "transactions", "error_rate", "p50", "p95", "p99",
	"unresolved", "resolved", "ignored", "ingested", "accepted", "not_accepted", "metric",
] as const;
export type FormulaVariable = (typeof formulaVariables)[number];
export type FormulaValues = Partial<Record<FormulaVariable, number | null>>;
type Evaluate = (values: FormulaValues) => number | null;

const variableNames = new Set<string>(formulaVariables);
const ingestionVariables = new Set<FormulaVariable>(["ingested", "accepted", "not_accepted"]);
const precedence: ReadonlyMap<string, number> = new Map([["+", 1], ["-", 1], ["*", 2], ["/", 2]]);
const numeric = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const finite = (value: number | null | undefined) => typeof value === "number" && Number.isFinite(value) ? value : null;

function operate(operator: string, a: number | null, b: number | null) {
	if (a === null || b === null) return null;
	switch (operator) {
		case "+": return finite(a + b);
		case "-": return finite(a - b);
		case "*": return finite(a * b);
		case "/": return b === 0 ? null : finite(a / b);
		default: return null;
	}
}

export function compileFormula(source: string) {
	if (!source.trim() || source.length > 256) return undefined;
	const tokens = source.match(/\s+|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[a-z_][a-z_0-9]*|./gu)?.filter((token) => !/^\s+$/.test(token)) ?? [];
	const variables = new Set<FormulaVariable>();
	let index = 0;

	function atom(): Evaluate {
		const token = tokens[index++];
		if (token === "+") return atom();
		if (token === "-") {
			const operand = atom();
			return (values) => {
				const value = operand(values);
				return value === null ? null : -value;
			};
		}
		if (token === "(") {
			const inside = expression(1);
			if (tokens[index++] !== ")") throw new SyntaxError();
			return inside;
		}
		if (token && numeric.test(token) && Number.isFinite(Number(token))) {
			const value = Number(token);
			return () => value;
		}
		if (variableNames.has(token)) {
			const name = token as FormulaVariable;
			variables.add(name);
			return (values) => finite(values[name]);
		}
		throw new SyntaxError();
	}

	function expression(minimum: number): Evaluate {
		let left = atom();
		for (let priority = precedence.get(tokens[index]); priority !== undefined && priority >= minimum; priority = precedence.get(tokens[index])) {
			const operator = tokens[index++];
			const a = left;
			const b = expression(priority + 1);
			left = (values) => operate(operator, a(values), b(values));
		}
		return left;
	}

	try {
		const evaluate = expression(1);
		if (index !== tokens.length) return undefined;
		return {
			evaluate,
			variables,
			canPlot: variables.size > 0 && [...variables].every((name) => ingestionVariables.has(name)),
		};
	} catch (error) {
		if (error instanceof SyntaxError) return undefined;
		throw error;
	}
}
