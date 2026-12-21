import {defineConfig} from "@playwright/test";
export default defineConfig({
 testDir:"./browser",timeout:20000,workers:2,
 use:{baseURL:"http://127.0.0.1:5267",channel:process.env.CHROME_CHANNEL,viewport:{width:1440,height:940}},
 webServer:{command:"node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5267 --strictPort",url:"http://127.0.0.1:5267/browser/"}
});
