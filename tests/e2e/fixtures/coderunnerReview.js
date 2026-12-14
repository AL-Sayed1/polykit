'use strict';
// Synthetic Moodle qtype_coderunner attempt-review HTML (Stage K3). Hand-written to reproduce the DOM structure of a
// CodeRunner 5.x review (examples table, answer textarea with data-lang, reset button preload, test-results table,
// author's solution). Contains no real course names, ids or student data.

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function examplesTable(headers, rows) {
  return `<p class="for-example-para">For example:</p><div class="coderunner-examples"><div class="table-responsive"><table class="table coderunnerexamples">
<thead><tr>${headers.map((h, i) => `<th class="header c${i}" scope="col">${h}</th>`).join('')}</tr></thead>
<tbody>${rows.map((r, j) => `<tr class="r${j % 2}">${r.map((c, i) => `<td class="cell c${i}"><pre class="tablecell">${esc(c)}</pre></td>`).join('')}</tr>`).join('')}</tbody>
</table></div></div>`;
}

function resultsTable(headers, rows) {
  const icon = '<i class="icon fa-regular fa-circle-check text-success fa-fw" title="Correct" role="img" aria-label="Correct"></i>';
  return `<div class="coderunner-test-results good"><div class="table-responsive"><table class="table coderunner-test-results">
<thead><tr><td class="header c0"></td>${headers.map((h, i) => `<th class="header c${i + 1}" scope="col">${h}</th>`).join('')}<td class="header lastcol"></td></tr></thead>
<tbody>${rows.map((r, j) => `<tr class="r${j % 2}"><td class="cell c0">${icon}</td>${r.map((c, i) => `<td class="cell c${i + 1}"><pre class="tablecell">${esc(c)}</pre></td>`).join('')}<td class="cell lastcol">${icon}</td></tr>`).join('')}</tbody>
</table></div><p>Passed all tests!</p></div>`;
}

// Function-style Python question with examples, one extra visible result row and the author's solution.
const FUNCTION_PRELOAD = 'def count_vowels(text):\n    # TODO\n    return 0';
const FUNCTION_SAMPLE = "def count_vowels(text):\n    return sum(1 for ch in text.lower() if ch in 'aeiou')";
const PYTHON_FUNCTION_HTML = `<div id="question-9-1" class="que coderunner adaptive_adapted_for_coderunner correct"><div class="info"><h3 class="no">Question <span class="qno">1</span></h3><div class="state">Correct</div></div><div class="content"><div class="formulation clearfix"><h4 class="accesshide">Question text</h4><input type="hidden" name="q9:1_:sequencecheck" value="3" /><div class="clearfix"><p>Write a function <code>count_vowels(text)</code> that returns how many vowels (a, e, i, o, u) the text contains.</p></div>
${examplesTable(['Test', 'Result'], [['print(count_vowels("banana"))', '3'], ['print(count_vowels("xyz"))', '0']])}
<div class="prompt"><label class="answerprompt" for="id_q9:1_answer">Answer:</label></div><input type="button" id="q9:1_-resetbutton" value="Reset answer" class="answer_reset_btn btn btn-secondary" data-reload-text="${esc(FUNCTION_PRELOAD)}" /><textarea class="coderunner-answer edit_code" name="q9:1_answer" id="id_q9:1_answer" data-lang="Python" readonly="">
def count_vowels(text):
    return len([c for c in text.lower() if c in &quot;aeiou&quot;])
</textarea></div><div class="outcome clearfix"><div class="feedback"><div class="specificfeedback clearfix">
${resultsTable(['Test', 'Expected', 'Got'], [['print(count_vowels("banana"))', '3', '3'], ['print(count_vowels("xyz"))', '0', '0'], ['print(count_vowels("AEIOU"))', '5', '5']])}
</div><div class="generalfeedback"><div class="clearfix"><p>Lower-case the text first, then count characters in the vowel set.</p></div></div><div class="rightanswer"><div class="sample-code-wrapper"><a id="id_link_q9:1_sampleanswer"><h6>Show/hide question author's solution (Python)</h6></a><div id="id_div_q9:1_sampleanswer" class="sample code"><textarea class="coderunner-answer edit_code" name="q9:1_sampleanswer" id="id_q9:1_sampleanswer" data-lang="Python" readonly="">
${esc(FUNCTION_SAMPLE)}</textarea></div></div></div></div></div></div></div><script>require(['qtype_coderunner/userinterfacewrapper'], function(amd) {amd.newUiWrapper("ace", "id_q9:1_answer");});</script>`;

// Program-style C++ question reading stdin, no author's solution revealed.
const CPP_PROGRAM_HTML = `<div id="question-9-2" class="que coderunner adaptive_adapted_for_coderunner incorrect"><div class="info"><h3 class="no">Question <span class="qno">2</span></h3><div class="state">Incorrect</div></div><div class="content"><div class="formulation clearfix"><div class="clearfix"><p>Read two integers from standard input and print their sum.</p></div>
${examplesTable(['Input', 'Result'], [['3 4', '7']])}
<input type="button" class="answer_reset_btn btn btn-secondary" data-reload-text="#include &lt;iostream&gt;&#10;int main() {&#10;    return 0;&#10;}" /><textarea class="coderunner-answer edit_code" name="q9:2_answer" data-lang="C++" readonly="">int main() { return 1; }</textarea></div><div class="outcome clearfix"><div class="feedback"><div class="specificfeedback clearfix">
${resultsTable(['Input', 'Expected', 'Got'], [['3 4', '7', ''], ['10 -2', '8', '']])}
</div></div></div></div></div>`;

// Java method question whose submission failed to compile: the review shows a syntax-error block instead of a
// results table, plus the author's solution.
const JAVA_SAMPLE = 'static int doubled(int n) {\n    return n * 2;\n}';
const JAVA_SYNTAX_ERROR_HTML = `<div id="question-9-3" class="que coderunner adaptive_adapted_for_coderunner incorrect"><div class="content"><div class="formulation clearfix"><div class="clearfix"><p>Write a Java method <code>static int doubled(int n)</code> that returns twice its argument.</p></div>
${examplesTable(['Test', 'Result'], [['System.out.println(doubled(21))', '42']])}
<input type="button" class="answer_reset_btn btn btn-secondary" data-reload-text="static int doubled(int n) {&#10;    return 0;&#10;}" /><textarea class="coderunner-answer edit_code" name="q9:3_answer" data-lang="Java" readonly="">static int doubled(int n) { return n * 2 }</textarea></div><div class="outcome clearfix"><div class="feedback"><div class="specificfeedback clearfix"><div class="coderunner-test-results bad"><h5>Syntax Error(s)</h5><pre class="pre_syntax_error">__tester__.java:2: error: ';' expected</pre></div></div><div class="rightanswer"><div class="sample-code-wrapper"><div class="sample code"><textarea class="coderunner-answer edit_code" name="q9:3_sampleanswer" data-lang="Java" readonly="">
${esc(JAVA_SAMPLE)}</textarea></div></div></div></div></div></div></div>`;

const CODERUNNER_REVIEW_QUESTIONS = Object.freeze([
  { slot: 1, type: 'coderunner', mark: '0.90', maxmark: '1.00', status: 'Correct', html: PYTHON_FUNCTION_HTML },
  { slot: 2, type: 'coderunner', mark: '0.00', maxmark: '1.00', status: 'Incorrect', html: CPP_PROGRAM_HTML },
  { slot: 3, type: 'coderunner', mark: '0.00', maxmark: '1.00', status: 'Incorrect', html: JAVA_SYNTAX_ERROR_HTML },
]);

module.exports = { CODERUNNER_REVIEW_QUESTIONS, FUNCTION_PRELOAD, FUNCTION_SAMPLE, JAVA_SAMPLE };
