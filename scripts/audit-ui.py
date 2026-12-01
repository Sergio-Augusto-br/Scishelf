"""Optional Firefox/WebDriver audit. Keeps all API-created examples.

Usage: python3 scripts/audit-ui.py docs/testes/AV2-.../manifest.json
Requires a geckodriver on 127.0.0.1:4444; no Python packages are installed.
"""

import base64
import json
import os
import pathlib
import shutil
import sys
import tempfile
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request


MANIFEST_PATH = pathlib.Path(sys.argv[1])
MANIFEST = json.loads(MANIFEST_PATH.read_text())
RUN = MANIFEST['runId']
OUT = MANIFEST_PATH.parent
SHOTS = OUT / 'screenshots'
SHOTS.mkdir(exist_ok=True)
BASE = MANIFEST['base']
FRONT = os.environ.get('SCISHELF_FRONTEND_URL', 'http://localhost:5173/').rstrip('/') + '/'
WD = os.environ.get('SCISHELF_WEBDRIVER_URL', 'http://127.0.0.1:4444').rstrip('/')
SESSION = None
RESULT = {'runId': RUN, 'mode': 'Firefox real, automação DOM e eventos de arquivo; falhas simuladas explicitadas por caso', 'cases': [], 'documents': {}, 'folders': {}}
if os.environ.get('SCISHELF_UI_RESUME') == '1':
    RESULT = json.loads((OUT / 'ui-results.json').read_text())
browser_directory = pathlib.Path(os.environ.get('SCISHELF_BROWSER_FILES_DIR', pathlib.Path.home() / 'snap/firefox/common'))
if not browser_directory.is_dir():
    browser_directory = pathlib.Path(tempfile.gettempdir())
PDF = browser_directory / (RUN + '-audit-ui.pdf')
shutil.copyfile(pathlib.Path('uploads/testes-scishelf') / RUN / 'completo-sintetico.pdf', PDF)
UNIQUE = 'uiworkflow' + RUN.replace('-', '')


def request(method, url, body=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(url, data=data, method=method, headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=90) as response:
            raw = response.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as error:
        detail = error.read().decode(errors='replace')
        raise RuntimeError(f'HTTP {error.code}: {detail[:1500]}') from error


def wd(method, path, data=None):
    result = request(method, WD + (f'/session/{SESSION}' if SESSION else '') + path, data)
    value = result.get('value') if result else None
    if isinstance(value, dict) and 'error' in value:
        raise RuntimeError(value)
    return value


def js(script, *args):
    return wd('POST', '/execute/sync', {'script': script, 'args': list(args)})


def wait(script, timeout=45):
    end = time.time() + timeout
    while time.time() < end:
        result = js(script)
        if result:
            return result
        time.sleep(.25)
    raise AssertionError('Timed out: ' + script + '\n' + js('return document.body.innerText')[:5000])


def has(text, timeout=45):
    return wait('return document.body.innerText.includes(' + json.dumps(text) + ')', timeout)


def navigate(fragment):
    wd('POST', '/url', {'url': FRONT + '#' + fragment})
    has('Serviços disponíveis', 90)
    wait("return document.querySelector('main h2') && !document.querySelector('main').innerText.includes('Carregando conteúdo…')", 90)
    js("""
      window.__auditRequests=[];
      window.__networkOriginal ??= window.fetch.bind(window);
      const original=window.__networkOriginal;
      window.fetch=async(u,o={})=>{
        const r=await original(u,o);
        let body;try{body=await r.clone().json()}catch{body={contentType:r.headers.get('content-type')}}
        __auditRequests.push({method:o.method||'GET',url:String(u),status:r.status,response:body});
        return r;
      };
    """)


def fill(selector, value, index=0):
    assert js("""
      const el=document.querySelectorAll(arguments[0])[arguments[2]];if(!el)return false;
      const proto=el.tagName==='SELECT'?HTMLSelectElement.prototype:el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto,'value').set.call(el,arguments[1]);
      el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));return true;
    """, selector, str(value), index), selector


def click(text, scope='document'):
    assert js("""
      const root=arguments[1]==='document'?document:document.querySelector(arguments[1]);
      const b=[...root.querySelectorAll('button')].find(x=>x.textContent.trim()===arguments[0]&&!x.closest('[hidden]'));
      if(!b||b.disabled)return false;b.click();return true;
    """, text, scope), 'Botão indisponível: ' + text


def card_click(title, button):
    assert js("""
      const card=[...document.querySelectorAll('section[aria-labelledby="citations-heading"] li')].find(l=>l.textContent.includes(arguments[0])&&[...l.querySelectorAll('button')].some(b=>b.textContent.trim()===arguments[1]));
      if(!card)return false;const b=[...card.querySelectorAll('button')].find(b=>b.textContent.trim()===arguments[1]);if(b.disabled)return false;b.click();return true;
    """, title, button), title + ': ' + button


def set_file():
    el = wd('POST', '/element', {'using': 'css selector', 'value': 'input[type=file]'})
    wd('POST', '/element/' + el['element-6066-11e4-a52e-4f735466cecf'] + '/value', {'text': str(PDF)})


def screenshot(name):
    target = SHOTS / (name + '.png')
    target.write_bytes(base64.b64decode(wd('GET', '/screenshot')))
    return str(target)


def checkpoint():
    (OUT / 'ui-results.json').write_text(json.dumps(RESULT, ensure_ascii=False, indent=2))


def case(case_id, requirements, title, expected, action, mode=None):
    started = time.monotonic()
    item = {'runId': RUN, 'caseId': case_id, 'requirements': requirements, 'title': title, 'expected': expected, 'mode': mode or RESULT['mode']}
    try:
        item['evidence'] = action()
        item['status'] = 'pass'
    except Exception as error:
        item['status'] = 'blocked' if isinstance(error, KeyError) else 'fail'
        item['error'] = str(error)
        item['traceback'] = traceback.format_exc()[-4000:]
        try:
            item['screenText'] = js('return document.body.innerText')[:10000]
            item['screenshot'] = screenshot(case_id + '-failure')
        except Exception:
            pass
    try:
        item['url'] = js('return location.href')
        item['requests'] = js('return window.__auditRequests||[]')
        js('window.__auditRequests=[]')
    except Exception:
        pass
    item['durationMs'] = round((time.monotonic() - started) * 1000)
    previous = next((c for c in RESULT['cases'] if c['caseId'] == case_id), None)
    if previous:
        RESULT.setdefault('previousAttempts', []).append(previous)
        RESULT['cases'] = [c for c in RESULT['cases'] if c['caseId'] != case_id]
    RESULT['cases'].append(item)
    checkpoint()
    print(item['status'].upper(), case_id, title, item.get('error', '')[:200], flush=True)


def catalog():
    navigate('catalog')
    assert js("return document.querySelector('#catalog-filter').value") == 'repositories'
    fill('#catalog-search', RUN)
    click('Buscar', 'form[aria-label="Busca no catálogo"]')
    wait("return [...document.querySelectorAll('main a')].some(a=>a.getAttribute('href')==='#folders/" + MANIFEST['folders']['types']['id'] + "')")
    assert not js("return document.body.innerText.toLowerCase().includes('consulta pública')")
    assert not js("return !!document.querySelector('nav[aria-label=\"Navegação principal\"] a[href=\"#new\"]')")
    assert not js("return [...document.querySelectorAll('main a')].some(a=>a.textContent.trim()==='Cadastrar documento')")
    navigate('new')
    assert js("return !!document.querySelector('#catalog-title')")
    return {'screenshot': screenshot('UI-01-catalogo'), 'legacyNewRoute': 'catalog'}


def create_repository():
    click('+ Criar repositório')
    fill('input[name=repositoryTitle]', 'TESTES AV2 ' + RUN + ' — 08 Interface e upload')
    fill('textarea[name=repositoryDescription]', 'Dados preservados dos testes na interface. Aprovações e citações sintéticas simulam a revisão do Pesquisador; ver relatório ' + RUN)
    click('Salvar repositório')
    has('criado.')
    repositories = request('GET', BASE + '/folders?q=' + urllib.parse.quote(RUN))
    created = next(x for x in repositories['items'] if '08 Interface' in x['title'])
    RESULT['folders']['ui'] = created
    return created


def type_forms():
    expected = {'journal_article': ['doi','journal'], 'conference_paper': ['doi','conference'], 'thesis': ['institution','program','degree'], 'dissertation': ['institution','program','degree'], 'undergraduate_thesis': ['institution','course'], 'technical_report': ['organization','reportNumber','version'], 'experimental_protocol': ['laboratory','version','protocolDate']}
    for kind, names in expected.items():
        navigate('documents/' + MANIFEST['documents'][kind]['id'])
        click('Editar metadados e autoria')
        for name in names:
            assert js('return !!document.querySelector(arguments[0])', '[name=' + name + ']'), kind + ':' + name
        click('Cancelar')
    return {'types': list(expected), 'mode': 'Campos de edição dos cadastros criados pela auditoria da API'}


def manual_document():
    navigate('folders/' + MANIFEST['folders']['types']['id'])
    fill('main select', 'undergraduate_thesis')
    set_file()
    click('Enviar PDF')
    has('PDF adicionado ao repositório.', 90)
    doc_id = wait("const a=[...document.querySelectorAll('main a')].find(a=>a.textContent.trim()==='Abrir documento e revisar aprovação');return a&&a.hash.split('/')[1]", 90)
    RESULT['documents']['manual'] = {'id': doc_id, 'title': '[TESTE ' + RUN + '] ' + UNIQUE + ' cadastro manual com PDF'}
    checkpoint()
    review_action = wait("return [...document.querySelectorAll('main button')].map(b=>b.textContent.trim()).find(t=>t==='Revisar dados do PDF'||t==='Preencher dados manualmente')", 90)
    click(review_action)
    has('Revisar cadastro')
    fill('input[name=title]', '[TESTE ' + RUN + '] ' + UNIQUE + ' cadastro manual com PDF')
    fill('input[name=year]', '2026')
    author_inputs = 'section[aria-label="Revisão dos dados do PDF"] fieldset fieldset input.input'
    fill(author_inputs, 'Pessoa da interface — TESTE ' + RUN)
    click('Adicionar autoria')
    fill(author_inputs, 'Coautoria da interface — TESTE ' + RUN, 2)
    fill('input[name=institution]', 'UFAM — TESTE NA INTERFACE')
    fill('input[name=course]', 'Sistemas de Informação')
    click('Salvar documento')
    has('Dados salvos.')
    navigate('documents/' + doc_id)
    wait("return [...document.querySelectorAll('main a')].some(a=>a.textContent.trim()==='Abrir PDF')", 90)
    record = request('GET', BASE + '/documents/' + doc_id)
    assert record['validationStatus'] == 'quarantine'
    assert len(record['authors']) == 2 and record['storageStatus'] == 'ready'
    return record


def explicit_approval():
    doc_id = RESULT['documents']['manual']['id']
    navigate('documents/' + doc_id)
    assert js("document.querySelector('input[name=reviewed]').click();return true")
    click('Aprovar documento')
    wait("return document.querySelector('article .badge').textContent.includes('Aprovado')")
    assert request('GET', BASE + '/documents/' + doc_id)['validationStatus'] == 'approved'
    return {'screenshot': screenshot('UI-05-aprovacao')}


def edit_approved():
    click('Editar metadados e autoria')
    fill('input[name=title]', '[TESTE ' + RUN + '] ' + UNIQUE + ' cadastro revisado pela interface')
    click('Salvar documento')
    has('Em quarentena')
    assert request('GET', BASE + '/documents/' + RESULT['documents']['manual']['id'])['validationStatus'] == 'quarantine'
    js("document.querySelector('input[name=reviewed]').click()")
    click('Aprovar documento')
    has('Aprovado')


def manual_citation():
    navigate('documents/' + RESULT['documents']['manual']['id'])
    click('Cadastrar referência manual')
    fill('section[aria-labelledby="citations-heading"] input[name=title]', 'Array programming with NumPy')
    fill('section[aria-labelledby="citations-heading"] input[name=doi]', '10.1038/s41586-020-2649-2')
    fill('section[aria-labelledby="citations-heading"] textarea[name=rawReference]', 'Referência criada somente para testar o fluxo visual; não é citação científica real. ' + RUN)
    click('Salvar candidato')
    has('Array programming with NumPy')
    card_click('Array programming with NumPy', 'Confirmar referência')
    wait("return [...document.querySelectorAll('section[aria-labelledby=\"citations-heading\"] li')].some(l=>l.textContent.includes('Array programming with NumPy')&&l.textContent.includes('Confirmada em'))")
    data = request('GET', BASE + '/documents/' + RESULT['documents']['manual']['id'] + '/citations')
    c = next(c for c in data['citations'] if c['snapshot'].get('doi') == '10.1038/s41586-020-2649-2')
    assert c['citedDocumentId'] is None
    RESULT['citationId'] = c['id']
    return c


def resolve_citation():
    card_click('Array programming with NumPy', 'Resolver destino')
    click('Sugerir por DOI ou título')
    wait("return [...document.querySelectorAll('button')].some(b=>b.textContent.includes('Array programming with NumPy')&&b.textContent.includes('10.1038'))")
    js("[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Array programming with NumPy')&&b.textContent.includes('10.1038')).click()")
    fill('textarea[name=evidence]', 'Teste visual autorizado: associação da referência sintética ao artigo real conferido nas fontes da auditoria ' + RUN)
    click('Confirmar destino')
    has('Evidência da resolução:')
    c = next(c for c in request('GET', BASE + '/documents/' + RESULT['documents']['manual']['id'] + '/citations')['citations'] if c['id'] == RESULT['citationId'])
    assert c['citedDocumentId'] == MANIFEST['documents']['journal_article']['id']
    return c


def reject_citation():
    click('Cadastrar referência manual')
    fill('section[aria-labelledby="citations-heading"] input[name=title]', 'Referência visual a rejeitar — ' + RUN)
    fill('section[aria-labelledby="citations-heading"] textarea[name=rawReference]', 'Referência sintética inválida para demonstração da rejeição.')
    click('Salvar candidato')
    has('Referência visual a rejeitar')
    card_click('Referência visual a rejeitar', 'Rejeitar')
    wait("return [...document.querySelectorAll('section[aria-labelledby=\"citations-heading\"] li')].some(l=>l.textContent.includes('Referência visual a rejeitar')&&l.textContent.includes('Rejeitado'))")


def upload_validation():
    navigate('folders/' + RESULT['folders']['ui']['id'])
    has('Arraste um PDF para cá')
    js("window.dropFiles=files=>{const d=new DataTransfer();files.forEach(f=>d.items.add(f));document.querySelector('[class*=border-dashed]').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:d}))};dropFiles([new File(['abc'],'nao-pdf.txt',{type:'text/plain'})])")
    has('Selecione um arquivo PDF.')
    js("dropFiles([new File([new Uint8Array(25*1024*1024+1)],'grande.pdf',{type:'application/pdf'})])")
    has('O PDF deve ter no máximo 25 MiB.')
    js("dropFiles([new File([],'vazio.pdf',{type:'application/pdf'})])")
    has('O PDF está vazio.')
    fill('select', 'undergraduate_thesis')
    set_file()
    has(PDF.name)
    js("document.querySelector('[role=tab][aria-label=\"Buscar documento existente\"]').click()")
    has('Buscar documentos')
    js("document.querySelector('[role=tab][aria-label=\"Enviar PDF\"]').click()")
    has(PDF.name)
    js("dropFiles([new File([arguments[0]],arguments[1],{type:'application/pdf'})])", PDF.read_bytes().decode('ascii'), PDF.name)
    return {'screenshot': screenshot('UI-10-upload')}


def upload_resume():
    folder_id = RESULT['folders']['ui']['id']
    js("""
      const tracked=window.fetch;
      window.__counts={create:0,upload:0,link:0};
      window.fetch=async(u,o={})=>{
        const m=o.method||'GET';
        if(m==='POST'&&String(u).endsWith('/documents'))__counts.create++;
        if(m==='POST'&&String(u).endsWith('/file'))__counts.upload++;
        if(m==='PUT'&&String(u).includes('/folders/')){__counts.link++;return new Response(JSON.stringify({message:'Falha de associação SIMULADA pela auditoria'}),{status:503,headers:{'Content-Type':'application/json'}})}
        return tracked(u,o);
      };
    """)
    click('Enviar PDF')
    has('Falha de associação SIMULADA', 90)
    assert js('return __counts') == {'create': 1, 'upload': 1, 'link': 1}
    doc_id = js('return sessionStorage.getItem(arguments[0])', 'scishelf:pending-pdf:' + folder_id)
    RESULT['documents']['upload'] = {'id': doc_id, 'title': 'PDF cadastrado dentro do repositório pela interface'}
    checkpoint()
    navigate('folders/' + folder_id)
    has('Continuar envio ao repositório')
    js("const tracked=window.fetch;window.__counts={create:0,upload:0,link:0};window.fetch=(u,o={})=>{const m=o.method||'GET';if(m==='POST'&&String(u).endsWith('/documents'))__counts.create++;if(m==='POST'&&String(u).endsWith('/file'))__counts.upload++;if(m==='PUT')__counts.link++;return tracked(u,o)}")
    click('Continuar envio ao repositório')
    has('PDF adicionado ao repositório.', 90)
    assert js('return __counts') == {'create': 0, 'upload': 0, 'link': 1}
    assert js('return sessionStorage.getItem(arguments[0])', 'scishelf:pending-pdf:' + folder_id) is None
    return {'id': doc_id, 'retryRequests': js('return __counts')}


def review_upload():
    has('Revisar dados do PDF', 90)
    click('Revisar dados do PDF')
    has('Revisar cadastro')
    assert js("return document.querySelector('input[name=year]').value") == '2026'
    fill('input[name=title]', '[TESTE ' + RUN + '] PDF de upload revisado na interface')
    click('Salvar documento')
    has('Dados salvos.')
    d = request('GET', BASE + '/documents/' + RESULT['documents']['upload']['id'])
    assert d['validationStatus'] == 'quarantine' and len(d['authors']) > 0
    return d


def existing_document():
    js("document.querySelector('[role=tab][aria-label=\"Buscar documento existente\"]').click()")
    fill('[role=tabpanel]:not([hidden]) input[type=search]', UNIQUE)
    click('Buscar documentos')
    doc_id = RESULT['documents']['manual']['id']
    wait('return [...document.querySelectorAll("option")].some(o=>o.value===' + json.dumps(doc_id) + ')')
    fill('[role=tabpanel]:not([hidden]) select.select.w-full', doc_id)
    click('Adicionar ao repositório')
    has('cadastro revisado pela interface')
    data = request('GET', BASE + '/folders/' + RESULT['folders']['ui']['id'] + '/documents')
    assert data['total'] == 2
    return {'folderId': RESULT['folders']['ui']['id'], 'total': data['total']}


def network():
    navigate('networks/' + MANIFEST['authors']['Alice']['id'])
    wait("return ![...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Consultar rede').disabled")
    fill('select[name=depth]', '3')
    click('Consultar rede')
    wait("return !!document.querySelector('canvas[role=img]')")
    js("[...document.querySelectorAll('details')].forEach(x=>x.open=true)")
    assert js('return !!document.querySelector(arguments[0])', 'a[href="#documents/' + MANIFEST['documents']['graph-three']['id'] + '"]')
    assert not js('return !!document.querySelector(arguments[0])', 'a[href="#documents/' + MANIFEST['documents']['graph-hidden']['id'] + '"]')
    return {'screenshot': screenshot('UI-14-rede-citacoes')}


def coauthors():
    fill('select[name=mode]', 'coauthors')
    click('Consultar rede')
    has(MANIFEST['authors']['Beatriz']['name'])
    assert js("return document.querySelector('canvas').getAttribute('aria-label').includes('coautoria')")
    assert not js("return document.querySelector('main').innerText.includes('Orientador de teste')")
    return {'screenshot': screenshot('UI-15-coautoria')}


def bibliographic_search():
    navigate('catalog')
    fill('#catalog-filter', 'approved')
    wait("return !!document.querySelector('input[name=doi]')")
    js("document.querySelector('details').open=true")
    fill('input[name=doi]', 'https://doi.org/10.1038/S41586-020-2649-2')
    fill('input[name=year]', '2020')
    fill('input[name=journal]', 'Nature')
    fill('#catalog-search', 'numpy')
    click('Buscar', 'form[aria-label="Busca no catálogo"]')
    has('Array programming with NumPy')
    wait('return [...document.querySelectorAll("main a")].filter(a=>a.getAttribute("href")===' + json.dumps('#documents/' + MANIFEST['documents']['journal_article']['id']) + ').length===1')
    return {'screenshot': screenshot('UI-16-busca')}


def homonym_lookup():
    navigate('networks')
    fill('input[type=search]', 'Homônimo de teste ' + RUN)
    click('Buscar identidade')
    wait("return [...document.querySelectorAll('button')].filter(b=>b.textContent.includes('Homônimo de teste')).length===2")
    return {'screenshot': screenshot('UI-17-homonimos')}


def pagination():
    navigate('folders/' + MANIFEST['folders']['pages']['id'])
    first = js("return [...document.querySelectorAll('main a[href^=\"#documents/\"]')].map(a=>a.getAttribute('href'))")
    click('Próxima', 'nav[aria-label="Paginação do repositório"]')
    wait("const nav=document.querySelector('nav[aria-label=\"Paginação do repositório\"]');return nav&&![...nav.querySelectorAll('button')].find(b=>b.textContent.trim()==='Anterior').disabled")
    second = wait("const links=[...document.querySelectorAll('main a[href^=\"#documents/\"]')].map(a=>a.getAttribute('href'));return links.length&&links.length<20&&links")
    assert not set(first).intersection(second)
    return {'page1': len(first), 'page2': len(second)}


def history():
    navigate('history/' + MANIFEST['documents']['graph-historical']['id'])
    has('Removido')
    assert not js("return !![...document.querySelectorAll('a')].find(a=>a.textContent.trim()==='Abrir PDF')")
    click('Consultar obras que citam este documento')
    wait("return !!document.querySelector('canvas[role=img]')")
    return {'screenshot': screenshot('UI-19-historico')}


def manual_recovery_notice():
    navigate('documents/' + MANIFEST['documents']['recovery-manual-pending']['id'])
    has('PDF_RECOVERY_FAILED')
    assert js("return !![...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Repetir recuperação do arquivo')")
    return {'screenshot': screenshot('UI-20-intervencao-manual')}


def delete_ui_document():
    doc_id = RESULT['documents']['manual']['id']
    navigate('documents/' + doc_id)
    click('Excluir documento do acervo')
    has('Confirmar exclusão')
    click('Confirmar exclusão')
    wait('return location.hash===' + json.dumps('#history/' + doc_id))
    has('Removido')
    record = request('GET', BASE + '/documents/' + doc_id + '/history')
    assert record['wasApproved'] and record['deletedAt']
    citations = request('GET', BASE + '/documents/' + doc_id + '/citations')
    assert any(c['id'] == RESULT['citationId'] for c in citations['citations'])
    return {'id': doc_id, 'history': record}


def responsive():
    navigate('catalog')
    js("const f=document.createElement('iframe');f.style='width:390px;height:844px;border:0';f.src=arguments[0];document.body.replaceChildren(f)", FRONT + '#folders/' + RESULT['folders']['ui']['id'])
    wait("return document.querySelector('iframe').contentDocument.body.innerText.includes('Arraste um PDF para cá')", 90)
    size = js("const f=document.querySelector('iframe');return {viewport:f.contentWindow.innerWidth,content:f.contentDocument.documentElement.scrollWidth}")
    assert size['viewport'] == 390 and size['content'] == 390, size
    return {'size': size, 'screenshot': screenshot('UI-22-responsivo-390')}


try:
    value = wd('POST', '/session', {'capabilities': {'alwaysMatch': {'browserName': 'firefox', 'moz:firefoxOptions': {'args': ['-headless']}}}})
    SESSION = value['sessionId']
    (OUT / 'webdriver-session.json').write_text(json.dumps({'sessionId': SESSION}))
    wd('POST', '/window/rect', {'width': 1280, 'height': 1050})
    cases = [
        ('UI-01', ['RF03'], 'Catálogo e busca de repositórios', 'Repositórios de teste visíveis e consulta pública ausente', catalog),
        ('UI-02', ['RF03'], 'Criar repositório pela interface', 'Novo repositório persistido e consultável', create_repository),
        ('UI-03', ['RF02','RF06'], 'Formulários dos sete tipos documentais', 'Campos específicos aparecem conforme o tipo', type_forms),
        ('UI-04', ['RF02','RF04'], 'Cadastro no repositório com duas autorias e PDF', 'Dois autores, PDF ready e quarentena', manual_document),
        ('UI-05', ['RF06'], 'Aprovar após aceite explícito na interface', 'Documento torna-se aprovado/public', explicit_approval),
        ('UI-06', ['RF06'], 'Editar aprovado e revisar novamente', 'Edição invalida aprovação e nova revisão aprova', edit_approved),
        ('UI-07', ['RF08','RN10'], 'Criar e confirmar referência externa', 'Citação confirmada com destino nulo', manual_citation),
        ('UI-08', ['RF08'], 'Sugerir e confirmar destino da referência', 'Destino escolhido e evidência preservados', resolve_citation),
        ('UI-09', ['RF08'], 'Rejeitar referência pela interface', 'Estado rejeitado sem citação nova', reject_citation),
        ('UI-10', ['RF04'], 'Área de arraste e validação de arquivos', 'Valida formato, tamanho e vazio; mantém seleção ao trocar abas', upload_validation),
        ('UI-11', ['RF04','RF09'], 'Retomar upload após recarregar página', 'Reutiliza cadastro e arquivo após falha de associação simulada', upload_resume),
        ('UI-12', ['RF05','RF06'], 'Revisar sugestões dentro do repositório', 'Salvar dados mantém quarentena', review_upload),
        ('UI-13', ['RF09'], 'Associar documento já cadastrado pela interface', 'Mesmo documento e PDF aparecem no repositório', existing_document),
        ('UI-14', ['RF01','RF12'], 'Renderizar rede de citações e lista equivalente', 'Canvas, distâncias e visibilidade correspondem aos dados', network),
        ('UI-15', ['RF01','RF12'], 'Renderizar coautorias e obras compartilhadas', 'Coautores reais da massa, orientador não incluído', coauthors),
        ('UI-16', ['RF10'], 'Combinar filtros bibliográficos pela interface', 'NumPy retorna por DOI, texto, ano e periódico', bibliographic_search),
        ('UI-17', ['RF10'], 'Apresentar homônimos para seleção', 'Duas identidades com o mesmo nome são exibidas', homonym_lookup),
        ('UI-18', ['RF09'], 'Paginar documentos do repositório', 'Páginas distintas sem repetição', pagination),
        ('UI-19', ['RF11','RF12'], 'Consultar histórico e rede de obra excluída', 'Histórico consultável, PDF inacessível, rede histórica disponível', history),
        ('UI-20', ['RNF13'], 'Apresentar intervenção manual rastreável', 'Código da ocorrência e ação de recuperação disponíveis', manual_recovery_notice),
        ('UI-21', ['RF11'], 'Excluir exemplo criado pela interface', 'Tombstone e citações preservados', delete_ui_document),
        ('UI-22', ['README'], 'Layout do repositório em viewport de 390px', 'Sem transbordamento horizontal da página', responsive),
    ]
    for args in cases:
        selected = os.environ.get('SCISHELF_UI_CASES')
        if selected and args[0] not in selected.split(','):
            continue
        case(*args)
finally:
    checkpoint()
    if SESSION:
        wd('DELETE', '')
    PDF.unlink(missing_ok=True)
    print(json.dumps({'runId': RUN, 'summary': {s: sum(c['status'] == s for c in RESULT['cases']) for s in ['pass','fail','blocked']}, 'preserved': True}), flush=True)
