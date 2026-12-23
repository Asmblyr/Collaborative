<script setup lang="ts">
import { computed, ref } from "vue";

interface Props {
  lang?: "en" | "ru";
}

const props = withDefaults(defineProps<Props>(), {
  lang: "en",
});

const activeTab = ref<"table" | "record">("table");

const copy = computed(() => {
  if (props.lang === "ru") {
    return {
      eyebrow: "Интерфейс в работе",
      title: "Общее пространство, где видно кто и что редактирует",
      subtitle:
        "Реальные скриншоты интерфейса Quorum в теме Cobalt — автоматически подстраиваются под выбранную тему сайта.",
      tabs: {
        table: {
          label: "Таблица и присутствие",
          badge: "Live-присутствие",
          address: "quorum.asmblyr.io/workspaces/operations/requests",
          caption:
            "Общая таблица заявок: статусы, связи с клиентами, сохранённые виды, фильтры и активные участники.",
          alt: "Таблица заявок в Quorum со статусами, связанными клиентами, живым присутствием и фильтрами",
        },
        record: {
          label: "Карточка и блокировка поля",
          badge: "Блокировка поля",
          address: "quorum.asmblyr.io/workspaces/operations/requests/REQ-104",
          caption:
            "Карточка записи рядом с таблицей: мягкая блокировка редактируемого поля, история изменений и обсуждение.",
          alt: "Карточка записи в Quorum с живой блокировкой поля, формой, историей и обсуждением",
        },
      },
    };
  }

  return {
    eyebrow: "Live interface",
    title: "A shared workspace built for teams editing at the same time",
    subtitle:
      "Real 2x captures of Quorum in the Cobalt UI — automatically matching your current light or dark theme.",
    tabs: {
      table: {
        label: "Table & Live Presence",
        badge: "Live presence",
        address: "quorum.asmblyr.io/workspaces/operations/requests",
        caption:
          "Shared requests table with statuses, related customers, saved views, filters, and live presence indicators.",
        alt: "Shared requests table in Quorum with statuses, related customers, live presence, and saved views",
      },
      record: {
        label: "Record Card & Field Locks",
        badge: "Field lock active",
        address: "quorum.asmblyr.io/workspaces/operations/requests/REQ-104",
        caption:
          "Record card opened beside the table showing active field-level locks, structured form fields, History, and Discussion.",
        alt: "Quorum record card beside the table showing a live field lock, editable form, History, and Discussion tabs",
      },
    },
  };
});

const current = computed(() => copy.value.tabs[activeTab.value]);

const darkSrc = computed(() =>
  activeTab.value === "table"
    ? `/assets/screenshots/requests-table-dark.${props.lang}.png`
    : `/assets/screenshots/request-record-dark.${props.lang}.png`,
);

const lightSrc = computed(() =>
  activeTab.value === "table"
    ? `/assets/screenshots/requests-table-light.${props.lang}.png`
    : `/assets/screenshots/request-record-light.${props.lang}.png`,
);
</script>

<template>
  <section class="q-section q-showcase">
    <div class="q-section-header">
      <span class="q-eyebrow">{{ copy.eyebrow }}</span>
      <h2>{{ copy.title }}</h2>
      <p>{{ copy.subtitle }}</p>
    </div>

    <div
      class="q-tabs"
      role="tablist"
    >
      <button
        type="button"
        role="tab"
        class="q-tab"
        :class="{ active: activeTab === 'table' }"
        :aria-selected="activeTab === 'table'"
        @click="activeTab = 'table'"
      >
        {{ copy.tabs.table.label }}
      </button>
      <button
        type="button"
        role="tab"
        class="q-tab"
        :class="{ active: activeTab === 'record' }"
        :aria-selected="activeTab === 'record'"
        @click="activeTab = 'record'"
      >
        {{ copy.tabs.record.label }}
      </button>
    </div>

    <div class="q-window">
      <div class="q-window-bar">
        <div
          class="q-window-dots"
          aria-hidden="true"
        >
          <span></span>
          <span></span>
          <span></span>
        </div>
        <div class="q-window-address">{{ current.address }}</div>
        <div class="q-live-pill">
          <span
            class="q-live-dot"
            aria-hidden="true"
          ></span>
          {{ current.badge }}
        </div>
      </div>

      <div class="q-window-body">
        <img
          :src="darkSrc"
          :alt="current.alt"
          class="q-shot q-shot-dark"
          loading="lazy"
        />
        <img
          :src="lightSrc"
          :alt="current.alt"
          class="q-shot q-shot-light"
          loading="lazy"
        />
      </div>
    </div>

    <p class="q-showcase-caption">{{ current.caption }}</p>
  </section>
</template>
