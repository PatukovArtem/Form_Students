const apiRequest = async (path, options = {}) => {
  const response = await fetch(path, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`);
  }

  return response.json();
};

const getSavedSurveys = () => apiRequest("/api/surveys");
const getSurveyById = (id) => apiRequest(`/api/surveys/${encodeURIComponent(id)}`);
const createSurveyOnServer = (survey) =>
  apiRequest("/api/surveys", {
    method: "POST",
    body: JSON.stringify(survey),
  });
const submitSurveyAnswers = (surveyId, submission) =>
  apiRequest(`/api/surveys/${encodeURIComponent(surveyId)}/submissions`, {
    method: "POST",
    body: JSON.stringify(submission),
  });

const surveyList = document.querySelector(".survey-list");

const renderSurveyCard = (survey) => {
  const card = document.createElement("article");
  card.className = "survey-card";
  card.dataset.status = survey.completed ? "completed" : "not-completed";

  const link = document.createElement("a");
  link.className = "survey-link";
  link.href = `survey.html?id=${encodeURIComponent(survey.id)}`;

  const title = document.createElement("h2");
  title.textContent = survey.title || "Без названия";

  const count = document.createElement("p");
  count.textContent = `${survey.questions.length} ${getQuestionWord(survey.questions.length)}`;

  const badge = document.createElement("span");
  badge.className = `status-badge ${survey.completed ? "status-badge-light" : "status-badge-dark"}`;
  badge.textContent = survey.completed ? "Пройден" : "Не пройден";

  link.append(title, count, badge);
  card.append(link);

  if (survey.completed) {
    const statsLink = document.createElement("a");
    statsLink.className = "stats-link";
    statsLink.href = `stats.html?id=${encodeURIComponent(survey.id)}`;
    statsLink.setAttribute("aria-label", "Открыть статистику опроса");

    const statsIcon = document.createElement("img");
    statsIcon.src = "иконки/статистика иконка.png";
    statsIcon.alt = "";

    statsLink.append(statsIcon);
    card.append(statsLink);
  }

  return card;
};

const getQuestionWord = (count) => {
  const mod10 = count % 10;
  const mod100 = count % 100;

  if (mod10 === 1 && mod100 !== 11) {
    return "вопрос";
  }

  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return "вопроса";
  }

  return "вопросов";
};

if (surveyList) {
  (async () => {
    const surveys = await getSavedSurveys();

    surveyList.replaceChildren();

    if (surveys.length === 0) {
      const emptyMessage = document.createElement("p");
      emptyMessage.className = "empty-surveys";
      emptyMessage.textContent = "Пока нет созданных опросов";
      surveyList.append(emptyMessage);
    } else {
      surveyList.append(...surveys.map(renderSurveyCard));
    }
  })().catch(() => {
    const emptyMessage = document.createElement("p");
    emptyMessage.className = "empty-surveys";
    emptyMessage.textContent = "Не удалось загрузить опросы";
    surveyList.replaceChildren(emptyMessage);
  });
}

const questionAddButton = document.querySelector(".question-add");
const questionTypes = document.querySelector(".question-types");
const questionsList = document.querySelector(".questions-list");
const editorForm = document.querySelector(".editor-form");
const surveyPassForm = document.querySelector(".survey-pass-form");
const surveyQuestionList = document.querySelector(".survey-question-list");
const statsQuestionList = document.querySelector(".stats-question-list");

const resizeTextArea = (textarea) => {
  textarea.style.height = "auto";
  textarea.style.height = `${textarea.scrollHeight}px`;
};

const setupAutoResize = (textarea) => {
  resizeTextArea(textarea);
  textarea.addEventListener("input", () => resizeTextArea(textarea));
};

document.querySelectorAll(".auto-resize").forEach(setupAutoResize);

const getCurrentSurveyId = () => new URLSearchParams(window.location.search).get("id");

if (editorForm) {
  editorForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const survey = collectSurvey();

    await createSurveyOnServer(survey);
    window.location.href = "index.html";
  });
}

if (questionAddButton && questionTypes) {
  questionAddButton.addEventListener("click", () => {
    const isOpen = questionAddButton.getAttribute("aria-expanded") === "true";

    questionAddButton.setAttribute("aria-expanded", String(!isOpen));
    questionTypes.classList.toggle("is-open", !isOpen);
  });
}

const questionTypeConfig = {
  single: {
    icon: "иконки/один ответ иконка.png",
    panelClass: "",
    withAnswers: true,
  },
  multiple: {
    icon: "иконки/несколько ответов иконка.png",
    panelClass: "",
    withAnswers: true,
  },
  text: {
    icon: "иконки/письменный ответ иконка.png",
    panelClass: "question-panel-text",
    withAnswers: false,
  },
};

const createAnswerRow = (answerNumber) => {
  const row = document.createElement("div");
  row.className = "answer-row";

  const input = document.createElement("textarea");
  input.className = "answer-input";
  input.rows = 1;
  input.placeholder = `${answerNumber} ответ`;
  input.setAttribute("aria-label", `${answerNumber} ответ`);
  setupAutoResize(input);

  row.append(input);
  return row;
};

const closeQuestionTypes = () => {
  if (!questionAddButton || !questionTypes) {
    return;
  }

  questionAddButton.setAttribute("aria-expanded", "false");
  questionTypes.classList.remove("is-open");
};

const createQuestionPanel = (type) => {
  const config = questionTypeConfig[type];
  const panel = document.createElement("article");
  panel.className = `question-panel ${config.panelClass}`.trim();
  panel.dataset.questionType = type;

  const heading = document.createElement("div");
  heading.className = "question-heading";

  const icon = document.createElement("img");
  icon.src = config.icon;
  icon.alt = "";

  const titleInput = document.createElement("textarea");
  titleInput.className = "question-title-input";
  titleInput.rows = 1;
  titleInput.placeholder = "Вопрос";
  titleInput.setAttribute("aria-label", "Текст вопроса");
  setupAutoResize(titleInput);

  heading.append(icon, titleInput);
  panel.append(heading);

  if (config.withAnswers) {
    const answersList = document.createElement("div");
    answersList.className = "answers-list";
    answersList.append(createAnswerRow(1));

    const answerAdd = document.createElement("button");
    answerAdd.className = "answer-add";
    answerAdd.type = "button";
    answerAdd.setAttribute("aria-label", "Добавить вариант ответа");
    answerAdd.textContent = "+";

    answerAdd.addEventListener("click", () => {
      const nextNumber = answersList.querySelectorAll(".answer-row").length + 1;
      const answerRow = createAnswerRow(nextNumber);

      answersList.append(answerRow);
      answerRow.querySelector(".answer-input").focus();
    });

    panel.append(answersList, answerAdd);
  }

  return panel;
};

const collectSurvey = () => {
  const title = document.querySelector(".title-input")?.value.trim() || "Без названия";
  const questions = [...document.querySelectorAll(".question-panel")].map((panel) => {
    const type = panel.dataset.questionType;
    const questionText = panel.querySelector(".question-title-input")?.value.trim() || "Вопрос";
    const answers = [...panel.querySelectorAll(".answer-input")]
      .map((input) => input.value.trim())
      .filter(Boolean);

    return {
      type,
      title: questionText,
      answers,
    };
  });

  return {
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    title,
    questions,
    completed: false,
    createdAt: new Date().toISOString(),
  };
};

document.querySelectorAll(".question-type").forEach((button) => {
  button.addEventListener("click", () => {
    const type = button.dataset.questionType;

    if (!questionsList || !questionTypeConfig[type]) {
      return;
    }

    const panel = createQuestionPanel(type);
    questionsList.append(panel);
    closeQuestionTypes();
    panel.querySelector(".question-title-input").focus();
  });
});

const createSurveyQuestionCard = (question, questionIndex) => {
  const card = document.createElement("article");
  card.className = "survey-question-card";

  const title = document.createElement("h2");
  title.className = "survey-question-title";
  title.textContent = question.title || "Вопрос";
  card.append(title);

  if (question.type === "text") {
    const answer = document.createElement("textarea");
    answer.className = "survey-text-answer";
    answer.name = `question-${questionIndex}`;
    answer.rows = 2;
    answer.setAttribute("aria-label", question.title || "Текстовый ответ");
    setupAutoResize(answer);
    card.append(answer);
    return card;
  }

  const options = document.createElement("div");
  options.className = "survey-options";

  const answers = question.answers.length > 0 ? question.answers : ["Ответ"];
  answers.forEach((answerText, answerIndex) => {
    const label = document.createElement("label");
    label.className = "survey-option";

    const input = document.createElement("input");
    input.className = "survey-answer-option";
    input.type = question.type === "multiple" ? "checkbox" : "radio";
    input.name = `question-${questionIndex}`;
    input.value = answerText;

    const text = document.createElement("span");
    text.textContent = answerText;

    label.append(input, text);
    options.append(label);
  });

  card.append(options);
  return card;
};

const collectSubmission = (survey) => ({
  submittedAt: new Date().toISOString(),
  answers: survey.questions.map((question, questionIndex) => {
    if (question.type === "text") {
      return {
        type: question.type,
        value: document.querySelector(`[name="question-${questionIndex}"]`)?.value.trim() || "",
      };
    }

    const checked = [...document.querySelectorAll(`[name="question-${questionIndex}"]:checked`)].map((input) => input.value);

    return {
      type: question.type,
      value: question.type === "multiple" ? checked : checked[0] || "",
    };
  }),
});

const validateSurveyAnswers = (survey) => {
  let firstInvalidControl = null;
  let isValid = true;

  survey.questions.forEach((question, questionIndex) => {
    const card = surveyQuestionList?.children[questionIndex];
    card?.classList.remove("is-invalid");

    if (question.type === "text") {
      const textarea = document.querySelector(`[name="question-${questionIndex}"]`);
      const isAnswered = Boolean(textarea?.value.trim());

      if (!isAnswered) {
        isValid = false;
        card?.classList.add("is-invalid");
        firstInvalidControl = firstInvalidControl || textarea;
      }

      return;
    }

    const options = [...document.querySelectorAll(`[name="question-${questionIndex}"]`)];
    const isAnswered = options.some((input) => input.checked);

    if (!isAnswered) {
      isValid = false;
      card?.classList.add("is-invalid");
      firstInvalidControl = firstInvalidControl || options[0];
    }
  });

  if (!isValid) {
    firstInvalidControl?.focus();
  }

  return isValid;
};

if (surveyPassForm && surveyQuestionList) {
  const surveyId = getCurrentSurveyId();
  let survey = null;
  const surveyTitle = document.querySelector("#survey-title");

  (async () => {
    survey = await getSurveyById(surveyId);

    if (!survey) {
      if (surveyTitle) {
        surveyTitle.textContent = "Опрос не найден";
      }

      surveyQuestionList.innerHTML = '<p class="empty-surveys">Такого опроса нет</p>';
      return;
    }

    if (surveyTitle) {
      surveyTitle.textContent = survey.title || "Без названия";
    }

    surveyQuestionList.replaceChildren(...survey.questions.map(createSurveyQuestionCard));
  })().catch(() => {
    if (surveyTitle) {
      surveyTitle.textContent = "Опрос не найден";
    }

    surveyQuestionList.innerHTML = '<p class="empty-surveys">Не удалось загрузить опрос</p>';
  });

  surveyPassForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!survey) {
      return;
    }

    if (!validateSurveyAnswers(survey)) {
      return;
    }

    await submitSurveyAnswers(survey.id, collectSubmission(survey));
    window.location.href = "index.html";
  });
}

const createStatsQuestionCard = (question, questionIndex, submissions) => {
  const card = document.createElement("article");
  card.className = "stats-question-card";

  const title = document.createElement("h2");
  title.className = "stats-question-title";
  title.textContent = question.title || "Вопрос";
  card.append(title);

  if (question.type === "text") {
    const list = document.createElement("ul");
    list.className = "stats-text-answer-list";
    const answers = submissions
      .map((submission) => submission.answers?.[questionIndex]?.value)
      .filter(Boolean);

    if (answers.length === 0) {
      const item = document.createElement("li");
      item.textContent = "Ответов пока нет";
      list.append(item);
    } else {
      answers.forEach((answer) => {
        const item = document.createElement("li");
        item.textContent = answer;
        list.append(item);
      });
    }

    card.append(list);
    return card;
  }

  const list = document.createElement("dl");
  list.className = "stats-answer-list";
  const answerCounts = new Map((question.answers.length > 0 ? question.answers : ["Ответ"]).map((answer) => [answer, 0]));

  submissions.forEach((submission) => {
    const answer = submission.answers?.[questionIndex]?.value;
    const selectedAnswers = Array.isArray(answer) ? answer : [answer].filter(Boolean);

    selectedAnswers.forEach((selectedAnswer) => {
      answerCounts.set(selectedAnswer, (answerCounts.get(selectedAnswer) || 0) + 1);
    });
  });

  answerCounts.forEach((count, answer) => {
    const row = document.createElement("div");
    row.className = "stats-answer-row";

    const term = document.createElement("dt");
    term.textContent = answer;

    const definition = document.createElement("dd");
    definition.textContent = `${count}`;

    row.append(term, definition);
    list.append(row);
  });

  card.append(list);
  return card;
};

if (statsQuestionList) {
  const surveyId = getCurrentSurveyId();
  const statsTitle = document.querySelector(".stats-survey-title");
  const statsTotal = document.querySelector(".stats-total");

  (async () => {
    const survey = await getSurveyById(surveyId);

    if (!survey) {
      if (statsTitle) {
        statsTitle.textContent = "Опрос не найден";
      }

      if (statsTotal) {
        statsTotal.textContent = "Кол-во прохождений: 0";
      }

      statsQuestionList.innerHTML = '<p class="empty-surveys">Такого опроса нет</p>';
      return;
    }

    const submissions = survey.submissions || [];

    if (statsTitle) {
      statsTitle.textContent = survey.title || "Без названия";
    }

    if (statsTotal) {
      statsTotal.textContent = `Кол-во прохождений: ${submissions.length}`;
    }

    statsQuestionList.replaceChildren(...survey.questions.map((question, index) => createStatsQuestionCard(question, index, submissions)));
  })().catch(() => {
    if (statsTitle) {
      statsTitle.textContent = "Опрос не найден";
    }

    if (statsTotal) {
      statsTotal.textContent = "Кол-во прохождений: 0";
    }

    statsQuestionList.innerHTML = '<p class="empty-surveys">Не удалось загрузить статистику</p>';
  });
}
