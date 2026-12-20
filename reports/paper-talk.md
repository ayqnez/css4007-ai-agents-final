# Paper Presentation Script

**Paper:** Yuan et al., *Replan, Repair, or Edit? A Unified Empirical Evaluation of Travel Agents for Itinerary Revision under Resource Disruptions*, arXiv:2609.19654, v1, 17 September 2026.

**Slides:** [paper-slides/slides.pdf](paper-slides/slides.pdf) (12 slides; [HTML version](paper-slides/index.html)).

**Length:** about 500 words: 5 minutes at a slow pace, with short pauses between slides. The limit is 5–7 minutes, so you have spare time and no need to hurry. Short sentences, one idea each. If you lose your place, look at the slide: every line here repeats what the slide shows.

**Numbers to remember:** 485 vs 484 of 500 · 64.7% vs 92.7% kept · 346 cases · 375 fix + 125 refuse.

---

## English

**Slide 1 — Title (0:00)**

Hello. My paper is called “Replan, Repair, or Edit?”. It came out on arXiv in September 2026. The question is simple. A plan breaks. What should an AI agent do? I chose it because my Study Planner has the same problem.

**Slide 2 — The problem (0:25)**

This is Figure 1. A traveller has a trip plan: flights, hotels, attractions. Then something breaks. A flight is cancelled, or a hotel is closed. Now the agent has two good options. Fix the plan. Or, if it is impossible, honestly say so. And the traveller wants the trip to change as little as possible.

**Slide 3 — Prior methods (0:55)**

There were three ways to do this. First, replan: build the whole plan again. That is LLM–Z3. Second, repair: fix only the broken part. That is IPyHOPPER, with no LLM. Third, edit: an LLM changes the plan directly. That is iTIMO. But each was tested differently, so nobody knew which is better.

**Slide 4 — Main contribution (1:25)**

The paper makes a fair comparison. One benchmark with 700 cases. The same input for every method. The same checker, called TREK. And three measures: success, stability and cost.

**Slide 5 — How the comparison works (1:45)**

This is Figure 2. Every method gets the same case. Each one tries in its own way: replan, repair or edit. Then the same checker gives the score.

**Slide 6 — Measuring stability (2:05)**

How do we measure stability? The paper counts slots: a flight, a hotel, the plan for a day. Preservation is the share of slots that stay the same. For example: ten slots, one flight cancelled. Repair changes one slot, so 90 percent stays. A replan changes four slots, so only 60 percent stays. Both plans are valid. But one is much better for the traveller.

**Slide 7 — Evaluation (2:40)**

The test set has 500 cases. In 375, a fix is possible. In 125, the right answer is to refuse. There are also 200 harder cases with several problems at once. They tested three LLMs: Gemini, DeepSeek and Qwen.

**Slide 8 — Results, Table 2 (3:05)**

Here are the results. The two best are LLM–Z3 with Gemini, 97 percent, and IPyHOPPER, almost 97 percent. Almost the same. But look at the last columns. LLM–Z3 makes more than six edits. IPyHOPPER makes only one.

**Slide 9 — The key finding (3:25)**

This is the main result. Both solved about 485 of 500 cases. But replanning kept only 65 percent of the trip. Repair kept 93 percent. Same success, very different trips.

**Slide 10 — Compound cases and cost (3:45)**

With harder cases, LLM–Z3 is still the best, at 93 percent. IPyHOPPER uses no LLM, but sometimes it is very slow. iTIMO uses about 17 times more tokens.

**Slide 11 — Limitations (4:05)**

There are limitations. The cases are synthetic, not real trips. Stability is measured only when the fix worked. My own question: is one edit always better? Changing a flight is harder than changing a museum. Maybe a mix is best: repair first, replan only if repair fails.

**Slide 12 — Takeaway (4:30)**

The conclusion: no method is best at everything. You choose by what matters most. My Study Planner does the same thing. When a student loses a time slot, it keeps the sessions that still fit and changes only what is needed. Thank you. Questions?

---

## Русский

**Слайд 1 — Титульный (0:00)**

Здравствуйте. Моя статья называется «Replan, Repair, or Edit?». Она вышла на arXiv в сентябре 2026 года. Вопрос простой. План сломался. Что должен сделать ИИ-агент? Я выбрал её, потому что у моего Study Planner та же задача.

**Слайд 2 — Задача (0:25)**

Это Figure 1. У путешественника есть план поездки: перелёты, отели, достопримечательности. Потом что-то ломается. Рейс отменили или отель закрыт. У агента два хороших варианта. Починить план. Или, если это невозможно, честно сказать об этом. И путешественник хочет, чтобы поездка изменилась как можно меньше.

**Слайд 3 — Прежние подходы (0:55)**

Было три способа. Первый — перепланировать: построить весь план заново. Это LLM–Z3. Второй — починить: исправить только сломанную часть. Это IPyHOPPER, без LLM. Третий — отредактировать: LLM сама меняет план. Это iTIMO. Но каждый проверяли по-своему, и никто не знал, какой лучше.

**Слайд 4 — Главный вклад (1:25)**

Статья делает честное сравнение. Один набор из 700 случаев. Одинаковый вход для всех методов. Один и тот же модуль проверки, TREK. И три мерила: успех, стабильность и стоимость.

**Слайд 5 — Как устроено сравнение (1:45)**

Это Figure 2. Каждый метод получает один и тот же случай. Каждый решает по-своему: перепланирует, чинит или редактирует. Потом один и тот же модуль проверки ставит оценку.

**Слайд 6 — Как измерить стабильность (2:05)**

Как измерить стабильность? Статья считает слоты: рейс, отель, план на день. Сохранение — это доля слотов, которые не изменились. Пример: десять слотов, один рейс отменили. Ремонт меняет один слот, значит, 90 процентов остаётся. Перепланирование меняет четыре слота, остаётся только 60 процентов. Оба плана правильные. Но один намного лучше для путешественника.

**Слайд 7 — Как проводили оценку (2:40)**

В тесте 500 случаев. В 375 исправление возможно. В 125 правильный ответ — отказать. Есть ещё 200 сложных случаев, где проблем несколько сразу. Проверили три LLM: Gemini, DeepSeek и Qwen.

**Слайд 8 — Результаты, Table 2 (3:05)**

Вот результаты. Два лучших: LLM–Z3 с Gemini, 97 процентов, и IPyHOPPER, почти 97 процентов. Почти одинаково. Но посмотрите на последние столбцы. LLM–Z3 делает больше шести правок. IPyHOPPER — только одну.

**Слайд 9 — Главный вывод (3:25)**

Это главный результат. Оба решили около 485 случаев из 500. Но перепланирование сохранило только 65 процентов поездки. Ремонт сохранил 93 процента. Успех одинаковый, а поездки очень разные.

**Слайд 10 — Сложные случаи и стоимость (3:45)**

На сложных случаях LLM–Z3 всё ещё лучший, 93 процента. IPyHOPPER не использует LLM, но иногда работает очень медленно. iTIMO тратит примерно в 17 раз больше токенов.

**Слайд 11 — Ограничения (4:05)**

Есть ограничения. Случаи синтетические, это не настоящие поездки. Стабильность считают, только когда исправление сработало. Мой вопрос: всегда ли одна правка лучше? Поменять рейс сложнее, чем поменять музей. Может быть, лучше всего смесь: сначала чинить, а перепланировать, только если ремонт не получился.

**Слайд 12 — Вывод (4:30)**

Вывод: нет метода, который лучше во всём. Выбирать нужно по тому, что важнее. Мой Study Planner делает то же самое. Когда студент теряет слот, он оставляет занятия, которые всё ещё помещаются, и меняет только то, что нужно. Спасибо. Вопросы?

---

## If they ask (short answers)

**Why is the success rate not enough?** Because two methods can both succeed and still change the plan very differently: 65% vs 93% kept.

**Why must the agent sometimes refuse?** In 125 cases a required hotel is gone. A plan without it breaks the request, so the honest answer is “impossible”.

**What is TREK?** The common checker. It checks every new plan or refusal in the same way, so the comparison is fair.

**Which method would you choose?** Repair first, because it keeps the plan. If repair fails, replan. That is what my Study Planner does.

## Если спросят (короткие ответы)

**Почему процента успеха мало?** Два метода могут оба справиться, но изменить план очень по-разному: 65% против 93%.

**Зачем агенту иногда отказывать?** В 125 случаях обязательный отель пропал. План без него нарушает запрос, поэтому честный ответ — «невозможно».

**Что такое TREK?** Общий модуль проверки. Он проверяет каждый новый план или отказ одинаково, поэтому сравнение честное.

**Какой метод выбрал бы ты?** Сначала ремонт, потому что он сохраняет план. Если не получилось — перепланирование. Так и работает мой Study Planner.
