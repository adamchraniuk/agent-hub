import { ref } from "vue";

/** The conversation lives only in the page, so what loads the page again asks first. */
export const hasConversation = ref(false);
