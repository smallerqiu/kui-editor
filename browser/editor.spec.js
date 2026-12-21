import { test, expect } from "@playwright/test";
for (const framework of ["vue","react"]) {
 test.describe(framework,()=>{
 test.beforeEach(async ({page})=>{
   page.on("pageerror",err=>{throw err});
   await page.goto("/browser/?framework="+framework);
   await expect(page.locator(".ProseMirror")).toBeVisible();
 });
 test("selection, nested color popup and narrow layout",async({page})=>{
  const content=page.locator(".ProseMirror");
  await content.selectText();
  await expect(page.locator(".k-editor-floating:not(.k-editor-slash)")).toBeVisible();
  await page.locator('[data-item="textColor"]').click();
  const panel=page.locator(".k-editor-color-panel");
  await expect(panel).toBeVisible();
  await panel.locator(".k-select").click();
  await page.locator(".k-select-item").filter({hasText:"RGB"}).click();
  await expect(panel.locator(".k-color-picker-rgb")).toBeVisible();
  await expect(content.locator("span")).toHaveCount(0);
  await panel.locator(".k-color-picker-presets span").first().click();
  await expect(content.locator("span[style]")).toBeVisible();
  await panel.locator('[data-color-action="confirm"]').click();
  await page.setViewportSize({width:420,height:700});
  await page.locator(".k-editor-more").click();
  await expect(page.locator('[data-item="link"]')).toBeVisible();
 });
 test("slash menu and grid",async({page})=>{
  const content=page.locator(".ProseMirror");
  await content.click();await page.keyboard.press("ControlOrMeta+a");await page.keyboard.type("/");
  await expect(page.locator(".k-editor-slash")).toBeVisible();
  await page.keyboard.press("Enter");await expect(content.locator("h1")).toHaveCount(1);
  await page.getByLabel("Table dimensions").click();
  await page.getByLabel("2 × 4",{exact:true}).click();
  await expect(content.locator("tr")).toHaveCount(2);
  await expect(content.locator("th")).toHaveCount(4);
 });
 test("markdown round trip",async({page})=>{
   await page.goto("/browser/?framework="+framework+"&markdown");
   await expect(page.locator(".ProseMirror h1")).toHaveText("Heading");
   expect(await page.evaluate(()=>window.handle.getMarkdown().trim())).toBe("# Heading");
 });
 test("resize image",async({page})=>{
   await page.evaluate(()=>window.handle.setContent('<img src="/browser/picture.svg" style="width: 50%">'));
   const img=page.locator(".ProseMirror img");
   await img.click();
   const grip=page.getByLabel("Drag to resize");
   await expect(grip).toBeVisible();
   const bounds=await grip.boundingBox();
   await page.mouse.move(bounds.x+5,bounds.y+5);await page.mouse.down();
   await page.mouse.move(bounds.x+100,bounds.y+5,{steps:5});await page.mouse.up();
   await expect.poll(()=>page.evaluate(()=>window.handle.getHTML())).not.toContain("50%");
   await expect(img).toBeVisible();
 });
 });
}
