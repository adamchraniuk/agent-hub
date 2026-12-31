import "./language.ts";
import { createApp } from "vue";
import App from "./App.vue";
import "ui/style.css";
import "agent-graph/style.css";
import "./legacy.css";
import "./style.css";

// The session of the whole system is a cookie for 127.0.0.1, so the panel cannot see it under "localhost".
if (location.hostname === "localhost") location.replace(location.href.replace("//localhost", "//127.0.0.1"));
else createApp(App).mount("#app");
