const local =
  '<div><section id="folders"><h2>本地文件夹</h2><p>仅在这台电脑上可用</p><fieldset><div class="divide-border"><button type=button class="w-full">添加文件夹</button></div></fieldset></section></div>'
const sources =
  '<section id="uploads"><h2>可用来源</h2><button type=button class="w-full">添加来源</button><input hidden type=file multiple></section>'
export const settings = (heading = '项目设置', folders = local) =>
  '<header><h1>' +
  heading +
  '</h1></header><div class="overflow-y-auto"><label>项目名称<input type=text value="同名"></label>' +
  sources +
  folders +
  '</div><footer><button type=button>高级设置</button><button type=submit disabled>保存</button></footer>'
export const create =
  '<header><h2>创建项目</h2></header><div class="overflow-y-auto"><button type=button role=radio aria-checked=true>本地项目</button><fieldset><label>项目名称<input id="chatgpt-project-name" name="project-name" type=text value="同名"></label></fieldset><div>此计算机<button type=button>添加</button></div><aside>添加现有文件夹</aside></div><footer><button type=submit>创建项目</button></footer>'
