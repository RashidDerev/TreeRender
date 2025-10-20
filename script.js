/* TreeRender — статическое приложение без сборки.
 * Основные части:
 *  1) tokenize: разбивает вход на токены (скобки и слова/числа)
 *  2) parse: строит дерево по расширенной скобочной грамматике
 *  3) renderAscii: печатает дерево в псевдографике, как в примере
 * Плюс: минимальная обработка ошибок.
 */

// ====== Лексер ======
function tokenize(input) {
  const tokens = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '(' || ch === ')') { tokens.push(ch); i++; continue; }
    // слово — последовательность символов, не содержащих пробелы и скобки
    let j = i;
    while (j < input.length && !/\s|\(|\)/.test(input[j])) j++;
    tokens.push(input.slice(i, j));
    i = j;
  }
  return tokens;
}

// Узел дерева
class Node {
  constructor(value) {
    this.value = value;      // string
    this.children = [];      // Node[]
  }
}

// ====== Парсер ======
// Грамматика (расширенная, допускаем обе формы записи дочерних):
// Group := "(" Atom Items* ")"
// Items := "(" Group ")" | Group | Atom [ ChildrenList ]
// ChildrenList := "(" Items* ")"
//
// То есть ребёнок с потомками может быть записан как "(X ...)" или как "X ( ... )".
function parse(input) {
  const tokens = tokenize(input);
  let pos = 0;

  function peek() { return tokens[pos]; }
  function next() { return tokens[pos++]; }
  function expect(tok, ctx) {
    const t = next();
    if (t !== tok) throw syntax(`Ожидалось '${tok}'${ctx ? ' ' + ctx : ''}, получено '${t ?? 'EOF'}'`);
    return t;
  }
  function syntax(message) {
    const context = tokens.slice(Math.max(0, pos-3), Math.min(tokens.length, pos+3)).join(' ');
    return new Error(`${message}. Позиция: ${pos}. Контекст: “… ${context} …”`);
  }

  function parseGroup() {
    expect('(', 'в начале группы');
    const head = next();
    if (!head || head === '(' || head === ')') {
      throw syntax('После "(" должен идти атом (значение узла)');
    }
    const node = new Node(head);

    while (peek() && peek() !== ')') {
      const t = peek();
      if (t === '(') {
        // Это может быть: (child ...), полноценная группа-ребёнок
        // или ChildrenList для предыдущего атома. Различаем по контексту:
        // Здесь мы внутри списка детей текущего node, и t === '('
        // — это точно полноценная группа-ребёнок.
        const child = parseGroup();
        node.children.push(child);
      } else {
        // t — атом: это ребёнок-лист; возможно, сразу за ним идёт "(...)"
        // — тогда это список его детей.
        const childAtom = next();
        const childNode = new Node(childAtom);
        if (peek() === '(') {
          const children = parseChildrenList();
          childNode.children.push(...children);
        }
        node.children.push(childNode);
      }
    }
    expect(')', 'в конце группы');
    return node;
  }

  function parseChildrenList() {
    // Возвращает массив узлов — детей «текущего» атома.
    expect('(', 'в начале списка детей');
    const list = [];
    while (peek() && peek() !== ')') {
      if (peek() === '(') {
        // ребёнок задан полноценной группой
        const g = parseGroup();
        list.push(g);
      } else {
        const atom = next();
        const n = new Node(atom);
        if (peek() === '(') {
          const ch = parseChildrenList();
          n.children.push(...ch);
        }
        list.push(n);
      }
    }
    expect(')', 'в конце списка детей');
    return list;
  }

  if (tokens.length === 0) throw new Error('Пустой ввод');
  const root = parseGroup();
  if (pos !== tokens.length) {
    throw new Error(`Лишние токены после конца дерева, начиная с '${tokens[pos]}'`);
  }
  return root;
}

// ====== Рендерер ======
// Используем 4-символьные «блоки» префикса на каждый уровень.
// Для предков, у которых есть ещё соседи справа, печатаем "|   ", иначе "    ".
// Узел с детьми печатаем как "value---+", лист — просто "value".
function renderAscii(root) {
  const lines = [];
  function prefixToString(activeFlags) {
    return activeFlags.map(f => (f ? "|   " : "    ")).join('');
  }
  function visit(node, ancestorActiveFlags, parentHasNextSibling) {
    const pref = prefixToString(ancestorActiveFlags);
    const label = node.children.length ? `${node.value}---+` : `${node.value}`;
    lines.push(pref + label);
    // Для детей добавляем флаг «у родителя есть следующий сосед?»
    const nextFlagsForChildren = ancestorActiveFlags.concat(parentHasNextSibling);
    node.children.forEach((child, i) => {
      const isLast = i === node.children.length - 1;
      // Для следующего уровня важно: у текущего узла есть сосед справа?
      visit(child, nextFlagsForChildren, !isLast);
    });
  }
  // Корень никогда не имеет «соседа сверху», поэтому parentHasNextSibling = false
  visit(root, [], false);
  return lines.join("\n");
}

// ====== UI ======
const $in = document.getElementById('input');
const $out = document.getElementById('output');
const $btnRender = document.getElementById('render');
const $btnExample = document.getElementById('example');
const $btnClear = document.getElementById('clear');

const EXAMPLE = "(1 (2 (4 5 6 (7) 108 (9)) 3))";

$btnExample.addEventListener('click', () => {
  $in.value = EXAMPLE;
  $btnRender.click();
});

$btnClear.addEventListener('click', () => {
  $in.value = '';
  $out.textContent = '';
  $in.focus();
});

$btnRender.addEventListener('click', () => {
  try {
    const text = $in.value.trim();
    if (!text) {
      $out.textContent = "Введите дерево, например:\n" + EXAMPLE;
      return;
    }
    const ast = parse(text);
    const ascii = renderAscii(ast);
    $out.textContent = ascii;
  } catch (err) {
    $out.textContent = "Ошибка: " + (err && err.message ? err.message : String(err));
  }
});

// Сделать пример по умолчанию при открытии
if (!$in.value.trim()) {
  $in.value = EXAMPLE;
  $btnRender.click();
}

// ====== Примитивные self-tests в консоли (бонус) ======
(function runQuickTests() {
  const cases = [
    ["(1 (2 (4 5 6 (7) 108 (9)) 3))", 8],
    ["(root (a (b c) d) e)", 5],
    ["(X)", 1],
    ["(A (B (C (D))))", 4],
    ["(1 (2 3 (4 (5 6))))", 6],
  ];
  try {
    for (const [input, minLines] of cases) {
      const ast = parse(input);
      const out = renderAscii(ast);
      const lines = out.split(/\n/);
      if (lines.length < minLines) throw new Error("слишком мало строк");
    }
    // console.info("Quick tests passed");
  } catch (e) {
    // console.warn("Quick tests failed:", e);
  }
})();
