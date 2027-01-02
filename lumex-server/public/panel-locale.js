/* Browser-only locale for LumeX's administrative UI. */
(() => {
  const key = 'lumex-panel-locale';
  const supported = ['pt-BR', 'es', 'en'];
  let locale = 'pt-BR';
  try {
    const saved = localStorage.getItem(key);
    if (supported.includes(saved)) locale = saved;
  } catch (_) {}
  document.documentElement.lang = locale;
  const messages = {
    "Diagnóstico da sessão • LumeX 8.0": {
        "es": "Diagnóstico de sesión • LumeX 8.0",
        "en": "Session diagnostics • LumeX 8.0"
    },
    "No app, abra Diagnóstico da sessão e toque em Copiar LX8. O painel lê os números neste navegador.": {
        "es": "En la aplicación, abre Diagnóstico de sesión y toca Copiar LX8. El panel lee los números en este navegador.",
        "en": "In the app, open Session diagnostics and tap Copy LX8. The panel reads the numbers in this browser."
    },
    "Cole a linha LX8": {
        "es": "Pega la línea LX8",
        "en": "Paste the LX8 line"
    },
    "O tempo inclui períodos sem rede. A mediana e o P95 consideram até 64 retomadas. O tráfego SSH pode incluir DNS.": {
        "es": "El tiempo incluye períodos sin red. La mediana y el P95 cubren hasta 64 recuperaciones. El tráfico SSH puede incluir DNS.",
        "en": "Times include offline periods. Median and P95 cover up to 64 recoveries. SSH traffic may include DNS."
    },
    "Resumo inválido. Copie a linha LX8 completa.": {
        "es": "Resumen no válido. Copia toda la línea LX8.",
        "en": "Invalid report. Copy the entire LX8 line."
    },
    "Conexão inicial": {
        "es": "Conexión inicial",
        "en": "Initial connection"
    },
    "Interrupções": {
        "es": "Interrupciones",
        "en": "Interruptions"
    },
    "Rede como primeiro sinal": {
        "es": "Red como primera señal",
        "en": "Network reported first"
    },
    "Retomadas concluídas": {
        "es": "Recuperaciones completadas",
        "en": "Completed recoveries"
    },
    "Última retomada": {
        "es": "Última recuperación",
        "en": "Latest recovery"
    },
    "Mediana": {
        "es": "Mediana",
        "en": "Median"
    },
    "Primeiros dados SSH após ativação": {
        "es": "Primeros datos SSH tras la activación",
        "en": "First SSH data after activation"
    },
    "Há uma interrupção sem retomada registrada.": {
        "es": "Hay una interrupción sin recuperación registrada.",
        "en": "One interruption has no recorded recovery."
    },
    "Poucas amostras para avaliar o P95.": {
        "es": "Pocas muestras para evaluar el P95.",
        "en": "Too few samples to assess P95."
    },
    "P95 é o tempo em que pelo menos 95% das retomadas terminaram.": {
        "es": "El P95 indica el tiempo en que finalizó al menos el 95% de las recuperaciones.",
        "en": "P95 is the time within which at least 95% of recoveries finished."
    },
    "Conferir portas do VPS-MANAGER": {
        "es": "Comprobar puertos de VPS-MANAGER",
        "en": "Check VPS-MANAGER ports"
    },
    "Na VPS de teste, execute": {
        "es": "En el VPS de prueba, ejecute",
        "en": "On the test VPS, run"
    },
    "Cole apenas a linha LX1. A leitura é local.": {
        "es": "Pegue solo la línea LX1. Se procesa localmente.",
        "en": "Paste only the LX1 line. It is processed locally."
    },
    "As portas são referências. A escuta não identifica o serviço nem confirma acesso externo ou autenticação.": {
        "es": "Los puertos son referencias. La escucha no identifica el servicio ni confirma el acceso externo o la autenticación.",
        "en": "Ports are examples. A listening socket does not identify the service or verify remote access or authentication."
    },
    "Escuta em interface de rede": {
        "es": "Escucha en interfaz de red",
        "en": "Listening on a network interface"
    },
    "Somente local": {
        "es": "Solo local",
        "en": "Loopback only"
    },
    "Sem escuta": {
        "es": "Sin escucha",
        "en": "No listener"
    },
    "Consulta indisponível": {
        "es": "Consulta no disponible",
        "en": "Status unavailable"
    },
    "Resumo inválido. Copie a linha LX1 completa.": {
        "es": "Resumen no válido. Copie la línea LX1 completa.",
        "en": "Invalid report. Copy the entire LX1 line."
    },
    "LumeX · Acesso ao Painel": {"es": "LumeX · Acceso al panel", "en": "LumeX · Panel sign-in"},
    "LumeX · Painel Administrativo": {"es": "LumeX · Panel administrativo", "en": "LumeX · Admin panel"},
    "Painel LumeX": {"es": "Panel LumeX", "en": "LumeX panel"},
    "Acesso ao painel administrativo": {"es": "Acceso al panel administrativo", "en": "Admin panel access"},
    "Usuário": {"es": "Usuario", "en": "Username"},
    "Senha": {"es": "Contraseña", "en": "Password"},
    "Entrar no painel": {"es": "Entrar al panel", "en": "Sign in"},
    "Sua sessão terminou. Entre novamente.": {"es": "Tu sesión terminó. Inicia sesión de nuevo.", "en": "Your session ended. Sign in again."},
    "Falha no login": {"es": "No se pudo iniciar sesión", "en": "Unable to sign in"},
    "Sessão expirada": {"es": "Sesión caducada", "en": "Session expired"},
    "Painel web": {"es": "Panel web", "en": "Web panel"},
    "Seções do painel": {"es": "Secciones del panel", "en": "Panel sections"},
    "Visão geral": {"es": "Vista general", "en": "Overview"},
    "Conexões": {"es": "Conexiones", "en": "Connections"},
    "Servidores VPS": {"es": "Servidores VPS", "en": "VPS servers"},
    "Categorias": {"es": "Categorías", "en": "Categories"},
    "Endpoints": {"es": "Puntos de conexión", "en": "Endpoints"},
    "Aplicativo": {"es": "Aplicación", "en": "App"},
    "Temas e WebView": {"es": "Temas y WebView", "en": "Themes and WebView"},
    "Modo Gamer": {"es": "Modo Gamer", "en": "Gaming mode"},
    "Modo Gamer e DNS": {"es": "Modo Gamer y DNS", "en": "Gaming mode and DNS"},
    "Reconexão": {"es": "Reconexión", "en": "Reconnection"},
    "Textos": {"es": "Textos", "en": "Texts"},
    "Build APK": {"es": "Compilar APK", "en": "APK build"},
    "Administração": {"es": "Administración", "en": "Administration"},
    "Logs": {"es": "Registros", "en": "Logs"},
    "Alterar senha": {"es": "Cambiar contraseña", "en": "Change password"},
    "Sair do painel": {"es": "Salir del panel", "en": "Sign out"},
    "Abrir menu": {"es": "Abrir menú", "en": "Open menu"},
    "Fechar menu": {"es": "Cerrar menú", "en": "Close menu"},
    "Resumo do painel.": {"es": "Resumen del panel.", "en": "Panel overview."},
    "Verificando…": {"es": "Verificando…", "en": "Checking…"},
    "Tema do painel": {"es": "Tema del panel", "en": "Panel theme"},
    "Idioma do painel": {"es": "Idioma del panel", "en": "Panel language"},
    "Resumo das categorias": {"es": "Resumen de categorías", "en": "Category summary"},
    "Filtrar categorias por status": {"es": "Filtrar categorías por estado", "en": "Filter categories by status"},
    "Todos os status": {"es": "Todos los estados", "en": "All statuses"},
    "Ativas": {"es": "Activas", "en": "Active"},
    "Desativadas": {"es": "Inactivas", "en": "Inactive"},
    "Configurações": {"es": "Configuraciones", "en": "Configurations"},
    "Resumo das conexões": {"es": "Resumen de conexiones", "en": "Connection summary"},
    "Filtrar itens…": {"es": "Filtrar elementos…", "en": "Filter items…"},
    "Filtros": {"es": "Filtros", "en": "Filters"},
    "Categoria": {"es": "Categoría", "en": "Category"},
    "Todas as categorias": {"es": "Todas las categorías", "en": "All categories"},
    "Protocolo": {"es": "Protocolo", "en": "Protocol"},
    "Todos os protocolos": {"es": "Todos los protocolos", "en": "All protocols"},
    "Status": {"es": "Estado", "en": "Status"},
    "Limpar filtros": {"es": "Limpiar filtros", "en": "Clear filters"},
    "Recarregar": {"es": "Recargar", "en": "Reload"},
    "Atualizar": {"es": "Actualizar", "en": "Refresh"},
    "Restaurar backup (.bak)": {"es": "Restaurar copia de seguridad (.bak)", "en": "Restore backup (.bak)"},
    "Restaurar": {"es": "Restaurar", "en": "Restore"},
    "Importar": {"es": "Importar", "en": "Import"},
    "Exportar": {"es": "Exportar", "en": "Export"},
    "+ Novo": {"es": "+ Nuevo", "en": "+ New"},
    "Ações": {"es": "Acciones", "en": "Actions"},
    "Restaurar backup": {"es": "Restaurar copia de seguridad", "en": "Restore backup"},
    "Importar JSON": {"es": "Importar JSON", "en": "Import JSON"},
    "Exportar JSON": {"es": "Exportar JSON", "en": "Export JSON"},
    "Salvar": {"es": "Guardar", "en": "Save"},
    "Guia rápido de configurações": {"es": "Guía rápida de configuraciones", "en": "Configuration quick guide"},
    "Organize e publique suas conexões.": {"es": "Organiza y publica tus conexiones.", "en": "Organize and publish your connections."},
    "Use": {"es": "Usa", "en": "Select"},
    "Adicionar": {"es": "Añadir", "en": "Add"},
    "para escolher um protocolo e configurar uma conexão. Use as setas para organizar os itens dentro da categoria. Depois de alterar a ordem, o status ou excluir um item, clique em": {"es": "para elegir un protocolo y configurar una conexión. Usa las flechas para ordenar los elementos de la categoría. Después de cambiar el orden, el estado o eliminar un elemento, pulsa", "en": "to pick a protocol and configure a connection. Use the arrows to order items within a category. After changing the order, updating a status, or deleting an item, click"},
    "para aplicar no app.": {"es": "para aplicar los cambios en la aplicación.", "en": "to apply the changes in the app."},
    "Guia rápido de categorias": {"es": "Guía rápida de categorías", "en": "Category quick guide"},
    "Organize as conexões que aparecem no app.": {"es": "Organiza las conexiones que aparecen en la aplicación.", "en": "Organize the connections shown in the app."},
    "Nova categoria": {"es": "Nueva categoría", "en": "New category"},
    "para definir nome, cor e ordem. Vincule as conexões pela aba": {"es": "para definir el nombre, el color y el orden. Vincula las conexiones en la pestaña", "en": "to set the name, color, and order. Link connections using the"},
    ". Para reordenar a lista, limpe a busca e selecione": {"es": ". Para reordenar la lista, borra la búsqueda y selecciona", "en": " tab. To reorder the list, clear the search and select"},
    "Log do servidor gRPC": {"es": "Registro del servidor gRPC", "en": "gRPC server log"},
    "Últimas 300 linhas": {"es": "Últimas 300 líneas", "en": "Last 300 lines"},
    "Existem": {"es": "Hay", "en": "There are"},
    "alterações não salvas": {"es": "cambios sin guardar", "en": "unsaved changes"},
    "nesta aba.": {"es": "en esta pestaña.", "en": "in this tab."},
    "Salvar agora": {"es": "Guardar ahora", "en": "Save now"},
    "Credencial de acesso ao painel web": {"es": "Credencial de acceso al panel web", "en": "Web panel credentials"},
    "Fechar": {"es": "Cerrar", "en": "Close"},
    "Senha atual": {"es": "Contraseña actual", "en": "Current password"},
    "Nova senha (mín. 8 caracteres)": {"es": "Contraseña nueva (mín. 8 caracteres)", "en": "New password (at least 8 characters)"},
    "Confirmar nova senha": {"es": "Confirmar contraseña nueva", "en": "Confirm new password"},
    "Cancelar": {"es": "Cancelar", "en": "Cancel"},
    "Atualizar senha": {"es": "Actualizar contraseña", "en": "Update password"},
    "Grafite e laranja": {"es": "Grafito y naranja", "en": "Graphite and orange"},
    "Azul-petróleo e menta": {"es": "Azul petróleo y menta", "en": "Teal and mint"},
    "Branco e azul": {"es": "Blanco y azul", "en": "White and blue"},
    "Grupos, prioridade e alternativas para SSH direto": {"es": "Grupos, prioridad y alternativas para SSH directo", "en": "Groups, priorities, and alternatives for direct SSH"},
    "Gerencie as conexões entregues ao aplicativo.": {"es": "Gestiona las conexiones que se envían a la aplicación.", "en": "Manage the connections delivered to the app."},
    "Organize as conexões em grupos visíveis no app.": {"es": "Organiza las conexiones en grupos visibles en la aplicación.", "en": "Organize connections into groups shown in the app."},
    "Cadastre os domínios/CDNs usados como endpoints.": {"es": "Registra los dominios y CDN usados como endpoints.", "en": "Register domains and CDNs used as endpoints."},
    "Crie temas, edite a interface e escolha qual será entregue ao aplicativo.": {"es": "Crea temas, edita la interfaz y elige el tema que se envía a la aplicación.", "en": "Create themes, edit the interface, and choose the theme delivered to the app."},
    "Importe ou edite os textos compatíveis com o LumeX. Para usar os dez rótulos, atualize para a versão 5.0.24 ou posterior.": {"es": "Importa o edita textos compatibles con LumeX. Para usar las diez etiquetas, actualiza a la versión 5.0.24 o posterior.", "en": "Import or edit LumeX-compatible text. To use all ten labels, update to version 5.0.24 or later."},
    "Perfis SSH • LumeX VPN 6.0.1 ou posterior": {"es": "Perfiles SSH • LumeX VPN 6.0.1 o posterior", "en": "SSH profiles • LumeX VPN 6.0.1 or later"},
    "Aplicativo LumeX 6.0 • As alterações valem após atualizar os servidores e iniciar uma nova conexão.": {"es": "Aplicación LumeX 6.0 • Los cambios se aplican después de actualizar los servidores e iniciar una conexión nueva.", "en": "LumeX 6.0 app • Changes apply after refreshing servers and starting a new connection."},
    "Controle a exibição de informações da conta no aplicativo.": {"es": "Controla cómo se muestra la información de la cuenta en la aplicación.", "en": "Control how account information is displayed in the app."},
    "Acompanhe o log do servidor gRPC em tempo real.": {"es": "Sigue el registro del servidor gRPC en tiempo real.", "en": "Follow the gRPC server log in real time."},
    "Gere o APK nesta VPS e baixe o arquivo pronto.": {"es": "Compila el APK en este VPS y descarga el archivo resultante.", "en": "Build the APK on this VPS and download the finished file."},
    "+ Nova categoria": {"es": "+ Nueva categoría", "en": "+ New category"},
    "+ Criar tema": {"es": "+ Crear tema", "en": "+ Create theme"},
    "+ Adicionar": {"es": "+ Añadir", "en": "+ Add"},
    "Editar": {"es": "Editar", "en": "Edit"},
    "Excluir": {"es": "Eliminar", "en": "Delete"},
    "Ativar": {"es": "Activar", "en": "Enable"},
    "Desativar": {"es": "Desactivar", "en": "Disable"},
    "Ativado": {"es": "Activado", "en": "Enabled"},
    "Desativado": {"es": "Desactivado", "en": "Disabled"},
    "Conectado": {"es": "Conectado", "en": "Connected"},
    "Desconectado": {"es": "Desconectado", "en": "Disconnected"},
    "Inativos": {"es": "Inactivos", "en": "Inactive"},
    "Servidor offline": {"es": "Servidor sin conexión", "en": "Server offline"},
    "Online": {"es": "En línea", "en": "Online"},
    "Offline": {"es": "Sin conexión", "en": "Offline"},
    "Ativo": {"es": "Activo", "en": "Active"},
    "Nome": {"es": "Nombre", "en": "Name"},
    "Cor": {"es": "Color", "en": "Color"},
    "Ordem": {"es": "Orden", "en": "Order"},
    "Sem nome": {"es": "Sin nombre", "en": "Unnamed"},
    "Nenhum item encontrado.": {"es": "No se encontraron elementos.", "en": "No items found."},
    "Nenhuma conexão encontrada.": {"es": "No se encontraron conexiones.", "en": "No connections found."},
    "Nenhuma categoria encontrada.": {"es": "No se encontraron categorías.", "en": "No categories found."},
    "Nenhuma configuração encontrada.": {"es": "No se encontraron configuraciones.", "en": "No configurations found."},
    "Carregando…": {"es": "Cargando…", "en": "Loading…"},
    "Salvando…": {"es": "Guardando…", "en": "Saving…"},
    "Senha alterada com sucesso.": {"es": "Contraseña cambiada.", "en": "Password changed."},
    "Informe a senha atual para definir uma nova senha.": {"es": "Introduce la contraseña actual para establecer una nueva.", "en": "Enter your current password to set a new one."},
    "Credenciais inválidas": {"es": "Credenciales incorrectas", "en": "Invalid credentials"},
    "Usuário ou senha incorretos": {"es": "Usuario o contraseña incorrectos", "en": "Incorrect username or password"},
    "Sair e descartar alterações não salvas?": {"es": "¿Salir y descartar los cambios sin guardar?", "en": "Sign out and discard unsaved changes?"},
    "Existem alterações não salvas nesta aba. Descartar?": {"es": "Hay cambios sin guardar en esta pestaña. ¿Descartarlos?", "en": "Discard unsaved changes in this tab?"},
    "Descartar as alterações não salvas deste tema?": {"es": "¿Descartar los cambios sin guardar de este tema?", "en": "Discard unsaved changes to this theme?"},
    "Descartar as alterações locais e carregar a versão do servidor?": {"es": "¿Descartar los cambios locales y cargar la versión del servidor?", "en": "Discard local changes and load the server version?"},
    "Restaurar o backup (.bak) do arquivo atual?": {"es": "¿Restaurar la copia de seguridad (.bak) del archivo actual?", "en": "Restore the current file from its backup (.bak)?"},
    "Use Atualizar para carregar a versão atual antes de alterar.": {"es": "Pulsa Actualizar para cargar la versión actual antes de editar.", "en": "Select Refresh to load the current version before editing."},
    "Você removeu todos os itens. Confirma apagar tudo?": {"es": "Has quitado todos los elementos. ¿Confirmas que quieres eliminarlos todos?", "en": "You removed every item. Delete them all?"},
    "Excluir este tema? Essa ação não pode ser desfeita.": {"es": "¿Eliminar este tema? Esta acción no se puede deshacer.", "en": "Delete this theme? This cannot be undone."},
    "Tema excluído.": {"es": "Tema eliminado.", "en": "Theme deleted."},
    "Desconhecido": {"es": "Desconocido", "en": "Unknown"},
    "Verificando servidor…": {"es": "Comprobando el servidor…", "en": "Checking server…"},
    "Sem dados": {"es": "Sin datos", "en": "No data"},
    "Detalhes": {"es": "Detalles", "en": "Details"},
    "Feito": {"es": "Listo", "en": "Done"},
    "Copiar": {"es": "Copiar", "en": "Copy"},
    "Copiado": {"es": "Copiado", "en": "Copied"},
    "Copiado!": {"es": "¡Copiado!", "en": "Copied!"},
    "Pesquisar": {"es": "Buscar", "en": "Search"},
    "Sim": {"es": "Sí", "en": "Yes"},
    "Não": {"es": "No", "en": "No"},
    "Iniciar": {"es": "Iniciar", "en": "Start"},
    "Parar": {"es": "Detener", "en": "Stop"},
    "Fechar prévia": {"es": "Cerrar vista previa", "en": "Close preview"},
    "Ver prévia": {"es": "Ver vista previa", "en": "Show preview"},
    "Baixar APK ARM64": {"es": "Descargar APK ARM64", "en": "Download ARM64 APK"},
    "Baixar APK universal": {"es": "Descargar APK universal", "en": "Download universal APK"},
    "Gerar outro APK": {"es": "Compilar otro APK", "en": "Build another APK"},
    "Gerar APK agora": {"es": "Compilar APK ahora", "en": "Build APK now"},
    "Iniciando…": {"es": "Iniciando…", "en": "Starting…"},
    "Compilando…": {"es": "Compilando…", "en": "Building…"},
    "Preparando compilação…": {"es": "Preparando compilación…", "en": "Preparing build…"},
    "Preparando envio…": {"es": "Preparando carga…", "en": "Preparing upload…"},
    "APK gerado. Use o botão para baixar.": {"es": "APK generado. Usa el botón para descargarlo.", "en": "APK built. Use the button to download it."},
    "Logs de compilação": {"es": "Registros de compilación", "en": "Build logs"},
    "Dados da conta": {"es": "Datos de la cuenta", "en": "Account information"},
    "Salvar alterações": {"es": "Guardar cambios", "en": "Save changes"},
    "Limpar": {"es": "Limpiar", "en": "Clear"},
    "Editar conexão": {"es": "Editar conexión", "en": "Edit connection"},
    "Nova conexão": {"es": "Nueva conexión", "en": "New connection"},
    "Selecione um protocolo": {"es": "Selecciona un protocolo", "en": "Select a protocol"},
    "Escolher protocolo": {"es": "Elegir protocolo", "en": "Choose a protocol"},
    "Gerenciar conexões": {"es": "Gestionar conexiones", "en": "Manage connections"},
    "Conexão": {"es": "Conexión", "en": "Connection"},
    "LumeX VPN": {"es": "LumeX VPN", "en": "LumeX VPN"},
    "Aplicar": {"es": "Aplicar", "en": "Apply"},
    "Voltar": {"es": "Volver", "en": "Back"},
    "Avançar": {"es": "Continuar", "en": "Next"},
    "Cadastrar VPS": {"es": "Registrar VPS", "en": "Add VPS"},
    "Servidor": {"es": "Servidor", "en": "Server"},
    "Porta": {"es": "Puerto", "en": "Port"},
    "Prioridade": {"es": "Prioridad", "en": "Priority"},
    "Selecionar": {"es": "Seleccionar", "en": "Select"},
    "Opções": {"es": "Opciones", "en": "Options"},
    "Nenhum registro.": {"es": "No hay registros.", "en": "No records."},
    "Tipo": {"es": "Tipo", "en": "Type"},
    "Descrição": {"es": "Descripción", "en": "Description"},
    "Endereço": {"es": "Dirección", "en": "Address"},
    "Informações": {"es": "Información", "en": "Information"},
    "Não configurado": {"es": "Sin configurar", "en": "Not configured"},
    "Teste": {"es": "Prueba", "en": "Test"},
    "Desabilitado": {"es": "Deshabilitado", "en": "Disabled"},
    "Habilitado": {"es": "Habilitado", "en": "Enabled"},
    "Verificar": {"es": "Comprobar", "en": "Check"},
    "Tentar novamente": {"es": "Volver a intentar", "en": "Try again"},
    "Remover": {"es": "Quitar", "en": "Remove"},
    "Novo servidor": {"es": "Nuevo servidor", "en": "New server"},
    "Salvar configuração": {"es": "Guardar configuración", "en": "Save configuration"},
    "Mostrar": {"es": "Mostrar", "en": "Show"},
    "Ocultar": {"es": "Ocultar", "en": "Hide"},
    "Padrão": {"es": "Predeterminado", "en": "Default"},
    "Obrigatório": {"es": "Obligatorio", "en": "Required"},
    "Opcional": {"es": "Opcional", "en": "Optional"},
    "Selecionar arquivo": {"es": "Seleccionar archivo", "en": "Choose file"},
    "Enviar": {"es": "Enviar", "en": "Upload"},
    "Build em andamento": {"es": "Compilación en curso", "en": "Build in progress"},
    "Baixar": {"es": "Descargar", "en": "Download"},
    "Versão": {"es": "Versión", "en": "Version"},
    "Versão do aplicativo": {"es": "Versión de la aplicación", "en": "App version"},
    "Nome do aplicativo": {"es": "Nombre de la aplicación", "en": "App name"},
    "Endereço do servidor": {"es": "Dirección del servidor", "en": "Server address"},
    "Configuração": {"es": "Configuración", "en": "Configuration"},
    "Usuário ou senha inválidos.": {"es": "Usuario o contraseña incorrectos.", "en": "Incorrect username or password."},
    "Alterar o idioma e descartar as alterações não salvas?": {"es": "¿Cambiar el idioma y descartar los cambios sin guardar?", "en": "Change the language and discard unsaved changes?"},
    "Sessão expirada.": {"es": "Sesión caducada.", "en": "Session expired."},
    "Não autenticado.": {"es": "No has iniciado sesión.", "en": "Not signed in."},
    "Muitas tentativas. Tente novamente em {minutes} min.": {"es": "Demasiados intentos. Vuelve a intentarlo en {minutes} min.", "en": "Too many attempts. Try again in {minutes} min."},
    "Conexões cadastradas": {"es": "Conexiones registradas", "en": "Registered connections"},
    "Ver todas": {"es": "Ver todas", "en": "View all"},
    "Perfis por protocolo": {"es": "Perfiles por protocolo", "en": "Profiles by protocol"},
    "Ações rápidas": {"es": "Acciones rápidas", "en": "Quick actions"},
    "Nenhum servidor cadastrado": {"es": "No hay servidores registrados", "en": "No servers registered"},
    "Use o formulário para adicionar uma VPS. Seus perfis de conexão continuam disponíveis.": {"es": "Usa el formulario para añadir un VPS. Tus perfiles de conexión siguen disponibles.", "en": "Use the form to add a VPS. Your connection profiles remain available."},
    "Servidores SSH": {"es": "Servidores SSH", "en": "SSH servers"},
    "Como funcionam os grupos?": {"es": "¿Cómo funcionan los grupos?", "en": "How do groups work?"},
    "O aplicativo mede a disponibilidade TCP na rede do usuário. Abra o perfil no LumeX 6.1 e toque em": {"es": "La aplicación mide la disponibilidad TCP desde la red del usuario. Abre el perfil en LumeX 6.1 y toca", "en": "The app measures TCP availability from the user's network. Open the profile in LumeX 6.1 and tap"},
    "Testar VPS e escolher modo": {"es": "Probar VPS y elegir modo", "en": "Test VPS and choose mode"},
    "Transferência de perfis e diagnóstico da VPS": {"es": "Transferencia de perfiles y diagnóstico del VPS", "en": "Profile transfer and VPS diagnostics"},
    "Confira o endereço e a impressão digital antes de confirmar. A importação acrescenta VPS ao cadastro.": {"es": "Comprueba la dirección y la huella digital antes de confirmar. Al importar se añaden VPS al registro.", "en": "Check the address and fingerprint before confirming. Importing adds VPS entries to the registry."},
    "Importar VPS ou abrir relatório do roteador": {"es": "Importar VPS o abrir informe del router", "en": "Import VPS or open router report"},
    "Backup do cadastro": {"es": "Copia de seguridad del registro", "en": "Registry backup"},
    "Cada alteração guarda a versão anterior das VPS. Restaurar substitui apenas esta lista. Uma nova restauração desfaz a última troca.": {"es": "Cada cambio guarda la versión anterior de los VPS. Restaurar sustituye solo esta lista. Otra restauración deshace el último cambio.", "en": "Each change saves the previous VPS list. Restoring replaces only this list. Restoring again undoes the last swap."},
    "Restaurar versão anterior": {"es": "Restaurar la versión anterior", "en": "Restore previous version"},
    "Nova VPS": {"es": "Nuevo VPS", "en": "New VPS"},
    "Publicar no app": {"es": "Publicar en la aplicación", "en": "Publish in the app"},
    "Confirme a identidade SSH diretamente na VPS. Nunca informe a senha da VPS aqui.": {"es": "Comprueba la identidad SSH directamente en el VPS. No introduzcas aquí la contraseña del VPS.", "en": "Verify the SSH identity directly on the VPS. Never enter your VPS password here."},
    "Salvar VPS": {"es": "Guardar VPS", "en": "Save VPS"},
    "Senha do administrador": {"es": "Contraseña del administrador", "en": "Administrator password"},
    "Confirmar": {"es": "Confirmar", "en": "Confirm"},
    "Preferências de desempenho": {"es": "Preferencias de rendimiento", "en": "Performance preferences"},
    "Os usuários podem mudar esses padrões em Motor VPN. As alterações valem após atualizar a lista de servidores e reconectar.": {"es": "Los usuarios pueden cambiar estos valores en Motor VPN. Los cambios se aplican tras actualizar la lista de servidores y volver a conectarse.", "en": "Users can change these defaults under VPN engine. Changes apply after refreshing the server list and reconnecting."},
    "Motor SSH • Android 6.1.2+": {"es": "Motor SSH • Android 6.1.2+", "en": "SSH engine • Android 6.1.2+"},
    "BTUN • padrão": {"es": "BTUN • predeterminado", "en": "BTUN • default"},
    "gVisor Netstack • experimental IPv4": {"es": "gVisor Netstack • IPv4 experimental", "en": "gVisor Netstack • experimental IPv4"},
    "gVisor experimental": {"es": "gVisor experimental", "en": "Experimental gVisor"},
    "O gVisor pode melhorar a estabilidade da conexão, mas também pode consumir mais bateria e usar mais memória RAM. O efeito varia conforme o aparelho e a rede.": {"es": "gVisor puede mejorar la estabilidad de la conexión, pero también puede consumir más batería y memoria RAM. El efecto varía según el dispositivo y la red.", "en": "gVisor can improve connection stability, but may use more battery and RAM. Its effect depends on the device and network."},
    "Aplica-se a perfis SSH quando o celular usa Automático. A seleção manual tem prioridade. Se o gVisor não iniciar, o app tenta o HEV.": {"es": "Se aplica a los perfiles SSH cuando el teléfono usa el modo automático. La selección manual tiene prioridad. Si gVisor no se inicia, la aplicación intenta usar HEV.", "en": "Applies to SSH profiles when the phone uses Automatic. Manual selection takes priority. If gVisor fails to start, the app tries HEV."},
    "Ativar Modo Gamer por padrão": {"es": "Activar el modo Gamer de forma predeterminada", "en": "Enable Gaming mode by default"},
    "O MTU automático fica entre 1280 e 1400. Buffers automáticos usam 8 KiB. Os valores manuais do aplicativo têm prioridade.": {"es": "La MTU automática se elige entre 1280 y 1400. Los búferes automáticos usan 8 KiB. Tienen prioridad los valores manuales de la aplicación.", "en": "Automatic MTU is between 1280 and 1400. Automatic buffers use 8 KiB. Manual app settings take priority."},
    "DNS pelo SSH": {"es": "DNS mediante SSH", "en": "DNS over SSH"},
    "TCP • DNS do perfil": {"es": "TCP • DNS del perfil", "en": "TCP • profile DNS"},
    "Jogos e redes • 6.2.0": {"es": "Juegos y redes • 6.2.0", "en": "Games and networks • 6.2.0"},
    "Jogos sugeridos • um pacote Android por linha": {"es": "Juegos sugeridos • un paquete de Android por línea", "en": "Suggested games • one Android package per line"},
    "A lista complementa os jogos identificados no celular. O usuário escolhe quais apps entram na VPN.": {"es": "La lista complementa los juegos detectados en el teléfono. El usuario elige qué aplicaciones usan la VPN.", "en": "This list supplements games detected on the phone. Users choose which apps use the VPN."},
    "Rede = ID do perfil": {"es": "Red = ID del perfil", "en": "Network = profile ID"},
    "Use wifi, mobile, 4g, 5g ou o código MCC+MNC da operadora. A operadora tem prioridade. O usuário confirma a troca em Motor VPN.": {"es": "Usa wifi, mobile, 4g, 5g o el código MCC+MNC del operador. El operador tiene prioridad. El usuario confirma el cambio en Motor VPN.", "en": "Use wifi, mobile, 4g, 5g, or the carrier MCC+MNC. The carrier takes priority. The user confirms the change under VPN engine."},
    "Consultar IDs dos perfis": {"es": "Consultar IDs de perfiles", "en": "View profile IDs"},
    "Aviso no app": {"es": "Aviso en la aplicación", "en": "In-app notice"},
    "Código da versão disponível • 0 desliga o aviso": {"es": "Código de la versión disponible • 0 desactiva el aviso", "en": "Available version code • 0 disables the notice"},
    "Recuperação automática": {"es": "Recuperación automática", "en": "Automatic recovery"},
    "O aplicativo continua tentando recuperar quedas do motor. Desconectar cancela a recuperação.": {"es": "La aplicación sigue intentando recuperarse ante fallos del motor. Desconectar cancela la recuperación.", "en": "The app keeps trying to recover from engine failures. Disconnecting cancels recovery."},
    "Quando reconectar": {"es": "Cuándo reconectar", "en": "When to reconnect"},
    "Reconectar ao mudar de rede": {"es": "Reconectar al cambiar de red", "en": "Reconnect when the network changes"},
    "Verificar a rede ao desbloquear a tela": {"es": "Comprobar la red al desbloquear la pantalla", "en": "Check network when unlocking the screen"},
    "Diagnóstico SSH": {"es": "Diagnóstico SSH", "en": "SSH diagnostics"},
    "Testar a saída TCP pelo túnel": {"es": "Probar la salida TCP por el túnel", "en": "Test outbound TCP through the tunnel"},
    "O servidor abre conexões TCP na porta 443 de 1.1.1.1 e, se necessário, 8.8.8.8. Esses destinos veem o IP de saída da VPS. Nenhuma credencial é enviada.": {"es": "El servidor abre conexiones TCP al puerto 443 de 1.1.1.1 y, si hace falta, de 8.8.8.8. Esos destinos ven la IP de salida del VPS. No se envían credenciales.", "en": "The server opens TCP connections to 1.1.1.1 on port 443 and falls back to 8.8.8.8 if needed. These destinations see the VPS egress IP. No credentials are sent."},
    "Intervalo": {"es": "Intervalo", "en": "Interval"},
    "Falhas consecutivas": {"es": "Fallos consecutivos", "en": "Consecutive failures"},
    "O teste só inicia a recuperação após uma resposta anterior e sem novos dados recebidos. Não mede a velocidade.": {"es": "La prueba solo inicia la recuperación si hubo una respuesta anterior y no se reciben datos nuevos. No mide la velocidad.", "en": "The test only triggers recovery after a prior response and when no new data has arrived. It does not measure speed."},
    "Mostre usuário, vencimento e limite de conexões no app.": {"es": "Muestra el usuario, el vencimiento y el límite de conexiones en la aplicación.", "en": "Show the username, expiry, and connection limit in the app."},
    "Minha conta • CheckUser 2.0 (app 6.3.0)": {"es": "Mi cuenta • CheckUser 2.0 (app 6.3.0)", "en": "My account • CheckUser 2.0 (app 6.3.0)"},
    "Abrir automaticamente após autenticação SSH ou LXPROTO BHTTP/XHTTP": {"es": "Abrir automáticamente tras la autenticación SSH o LXPROTO BHTTP/XHTTP", "en": "Open automatically after SSH or LXPROTO BHTTP/XHTTP authentication"},
    "Mostrar servidor e modo no aplicativo": {"es": "Mostrar el servidor y el modo en la aplicación", "en": "Show server and mode in the app"},
    "API opcional de contas vinculadas": {"es": "API opcional de cuentas vinculadas", "en": "Optional linked accounts API"},
    "A consulta por código é manual. O código é individual e deve ficar fora do painel. O serviço mantém um cadastro separado na VPS.": {"es": "La consulta por código es manual. El código es individual y debe mantenerse fuera del panel. El servicio mantiene un registro separado en el VPS.", "en": "Code lookup is manual. Each code is individual and should stay out of the panel. The service keeps a separate registry on the VPS."},
    "Avisar quando faltarem até": {"es": "Avisar cuando queden hasta", "en": "Notify when there are up to"},
    "dias (0 desativa)": {"es": "días (0 desactiva)", "en": "days left (0 disables)"},
    "Aviso de vencimento": {"es": "Aviso de vencimiento", "en": "Expiry notice"},
    "Modos excluídos, separados por vírgula": {"es": "Modos excluidos, separados por comas", "en": "Excluded modes, comma-separated"},
    "IDs de perfis excluídos": {"es": "IDs de perfiles excluidos", "en": "Excluded profile IDs"},
    "Permitir CheckUser no aplicativo": {"es": "Permitir CheckUser en la aplicación", "en": "Allow CheckUser in the app"},
    "URL HTTPS do CheckUser": {"es": "URL HTTPS de CheckUser", "en": "CheckUser HTTPS URL"},
    "Use a URL do serviço configurado no VPS-MANAGER. Deixe em branco para desativar só o LXPROTO. Não insira senha nem token aqui.": {"es": "Usa la URL del servicio configurado en VPS-MANAGER. Déjala en blanco para desactivar solo LXPROTO. No introduzcas contraseñas ni tokens aquí.", "en": "Use the service URL configured in VPS-MANAGER. Leave it blank to disable only LXPROTO. Do not enter a password or token here."},
    "Estilos do aviso": {"es": "Estilos del aviso", "en": "Notice styles"},
    "Personalizar": {"es": "Personalizar", "en": "Customize"},
    "Cores, fonte e tamanho": {"es": "Colores, fuente y tamaño", "en": "Colors, font, and size"},
    "Personalizar modal": {"es": "Personalizar diálogo", "en": "Customize dialog"},
    "Fonte": {"es": "Fuente", "en": "Font"},
    "Largura": {"es": "Ancho", "en": "Width"},
    "Altura mín.": {"es": "Altura mín.", "en": "Min. height"},
    "A prévia ajusta textos com pouco contraste para manter a leitura.": {"es": "La vista previa ajusta los textos con poco contraste para que sean legibles.", "en": "The preview adjusts low-contrast text to keep it readable."},
    "Restaurar visual": {"es": "Restablecer apariencia", "en": "Reset appearance"},
    "Aplicar tema": {"es": "Aplicar tema", "en": "Apply theme"},
    "Prévia ao vivo": {"es": "Vista previa en vivo", "en": "Live preview"},
    "Compatibilidade e funcionamento": {"es": "Compatibilidad y funcionamiento", "en": "Compatibility and behavior"},
    "Confira se o CheckUser está habilitado no VPS-MANAGER e no aplicativo. Funciona com": {"es": "Comprueba que CheckUser esté activado en VPS-MANAGER y en la aplicación. Funciona con", "en": "Make sure CheckUser is enabled in VPS-MANAGER and in the app. It works with"},
    "SSH direto": {"es": "SSH directo", "en": "Direct SSH"},
    "SSH + BHTTP clássico": {"es": "SSH + BHTTP clásico", "en": "SSH + classic BHTTP"},
    "e, desde a versão 5.0.53,": {"es": "y, desde la versión 5.0.53,", "en": "and, since version 5.0.53,"},
    "Enviar APK base": {"es": "Subir APK base", "en": "Upload base APK"},
    "Escolha o APK base oficial (até 128 MiB). O painel confere o SHA-256 antes de guardar o arquivo; o envio por FTP e a opção 14 continuam disponíveis.": {"es": "Elige el APK base oficial (hasta 128 MiB). El panel comprueba el SHA-256 antes de guardar el archivo. La carga por FTP y la opción 14 siguen disponibles.", "en": "Choose the official base APK (up to 128 MiB). The panel checks SHA-256 before saving it. FTP upload and option 14 remain available."},
    "Escolher APK base": {"es": "Elegir APK base", "en": "Choose base APK"},
    "Gerar APK nesta VPS": {"es": "Compilar APK en este VPS", "en": "Build APK on this VPS"},
    "O APK será compilado apontando para": {"es": "El APK se compilará para conectarse a", "en": "The APK will be built to connect to"},
    "Edição:": {"es": "Edición:", "en": "Edition:"},
    "Universal · 32 e 64 bits": {"es": "Universal · 32 y 64 bits", "en": "Universal · 32 and 64 bits"},
    "ARM64 · APK leve (64 bits)": {"es": "ARM64 · APK ligero (64 bits)", "en": "ARM64 · Slim APK (64-bit)"},
    "Baixar APK gerado": {"es": "Descargar APK generado", "en": "Download finished APK"},
    "Envie a base da edição desejada. Se não souber a arquitetura do aparelho, use Universal.": {"es": "Sube la base de la edición deseada. Si no sabes la arquitectura del dispositivo, usa Universal.", "en": "Upload the base for the desired edition. If you do not know the device architecture, choose Universal."},
    "Detalhes da compilação": {"es": "Detalles de compilación", "en": "Build details"},
    "Status do servidor": {"es": "Estado del servidor", "en": "Server status"},
    "Host no APK": {"es": "Host en el APK", "en": "APK host"},
    "Porta gRPC": {"es": "Puerto gRPC", "en": "gRPC port"},
    "Painel": {"es": "Panel", "en": "Panel"},
    "chave privada reply": {"es": "clave privada de respuesta", "en": "private reply key"},
    "Compilador na VPS": {"es": "Compilador en el VPS", "en": "VPS build tool"},
    "APK base": {"es": "APK base", "en": "Base APK"},
    "Senha de assinatura": {"es": "Contraseña de firma", "en": "Signing password"},
    "Chaves públicas": {"es": "Claves públicas", "en": "Public keys"},
    "Disponíveis para o fluxo manual em um PC. A chave privada não é exposta pelo painel.": {"es": "Disponibles para el proceso manual en un PC. El panel no expone la clave privada.", "en": "Available for manual builds on a PC. The panel does not expose the private key."},
    "Baixar ca.pem": {"es": "Descargar ca.pem", "en": "Download ca.pem"},
    "Baixar server_reply_key.json": {"es": "Descargar server_reply_key.json", "en": "Download server_reply_key.json"},
    "Compilação manual opcional (PC)": {"es": "Compilación manual opcional (PC)", "en": "Optional manual build (PC)"},
    "Se preferir compilar fora da VPS, use estes comandos na pasta": {"es": "Si prefieres compilar fuera del VPS, usa estos comandos en la carpeta", "en": "To build outside the VPS, run these commands in the"},
    "com o SDK Android e as dependências instaladas:": {"es": "con el SDK de Android y las dependencias instalados:", "en": "directory with the Android SDK and dependencies installed:"},
    "Observações": {"es": "Observaciones", "en": "Notes"},
    "O APK embute o host, a porta, a CA e a chave pública de assinatura.": {"es": "El APK incluye el host, el puerto, la CA y la clave pública de firma.", "en": "The APK embeds the host, port, CA, and public signing key."},
    "Se as chaves do servidor forem regeneradas, gere um novo APK antes de distribuir o app.": {"es": "Si se regeneran las claves del servidor, compila un APK nuevo antes de distribuir la aplicación.", "en": "If server keys are regenerated, build a new APK before distributing the app."},
    "O painel sincroniza somente as chaves públicas para o compilador; a chave privada do servidor nunca é copiada.": {"es": "El panel sincroniza solo las claves públicas con el compilador; nunca copia la clave privada del servidor.", "en": "The panel syncs only public keys to the build tool. It never copies the server's private key."},
    "Após instalar, limpe os dados do app se a lista de conexões não atualizar.": {"es": "Después de instalar, borra los datos de la aplicación si no se actualiza la lista de conexiones.", "en": "After installation, clear the app data if the connection list does not update."},
    "PERSONALIZAÇÃO": {"es": "PERSONALIZACIÓN", "en": "CUSTOMIZATION"},
    "Temas do aplicativo": {"es": "Temas de la aplicación", "en": "App themes"},
    "Crie layouts visuais, edite o HTML e escolha qual interface será servida ao APK.": {"es": "Crea diseños visuales, edita el HTML y elige qué interfaz se enviará al APK.", "en": "Create visual layouts, edit the HTML, and choose which interface the APK receives."},
    "Duplicar": {"es": "Duplicar", "en": "Duplicate"},
    "Renomear": {"es": "Cambiar nombre", "en": "Rename"},
    "PERSONALIZAÇÃO · APP CONFIG": {"es": "PERSONALIZACIÓN · CONFIGURACIÓN DE LA APP", "en": "CUSTOMIZATION · APP CONFIG"},
    "Gerencie os layouts do app. Edite um tema, confira a prévia e ative o que será entregue ao APK.": {"es": "Gestiona los diseños de la aplicación. Edita un tema, revisa la vista previa y activa el que se enviará al APK.", "en": "Manage app layouts. Edit a theme, check its preview, and activate the one the APK should receive."},
    "Opcional. Deixe vazio para ocultar no tema padrão.": {"es": "Opcional. Déjalo vacío para ocultarlo en el tema predeterminado.", "en": "Optional. Leave blank to hide it in the default theme."},
    "COR": {"es": "COLOR", "en": "COLOR"},
    "NÚMERO": {"es": "NÚMERO", "en": "NUMBER"},
    "Visualizar": {"es": "Ver", "en": "Preview"},
    "Sair": {"es": "Salir", "en": "Exit"},
    "APLICATIVO · HTML": {"es": "APLICACIÓN · HTML", "en": "APP · HTML"},
    "Código HTML": {"es": "Código HTML", "en": "HTML code"},
    "PRÉ-VISUALIZAÇÃO": {"es": "VISTA PREVIA", "en": "PREVIEW"},
    "Selecionar tudo": {"es": "Seleccionar todo", "en": "Select all"},
    "Lista de configurações": {"es": "Lista de configuraciones", "en": "Configuration list"},
    "Prévia da conexão": {"es": "Vista previa de la conexión", "en": "Connection preview"},
    "Resumo sem credenciais ou conteúdo privado do túnel.": {"es": "Resumen sin credenciales ni contenido privado del túnel.", "en": "Summary without credentials or private tunnel data."},
    "Cor da categoria (hexadecimal opcional)": {"es": "Color de la categoría (hexadecimal opcional)", "en": "Category color (optional hex)"},
    "Matiz": {"es": "Matiz", "en": "Hue"},
    "Opacidade": {"es": "Opacidad", "en": "Opacity"},
    "Ajuste fino da cor": {"es": "Ajuste fino del color", "en": "Fine color adjustment"},
    "Saturação": {"es": "Saturación", "en": "Saturation"},
    "Brilho": {"es": "Brillo", "en": "Brightness"},
    "Defina nome, ordem, status e cor.": {"es": "Define el nombre, el orden, el estado y el color.", "en": "Set name, order, status, and color."},
    "Inativo": {"es": "Inactivo", "en": "Inactive"},
    "Use um PNG público via HTTPS. Recomendado 128 × 128 px, máximo 2048 × 2048 px. A imagem será carregada pelo celular.": {"es": "Usa un PNG público mediante HTTPS. Se recomiendan 128 × 128 px, con un máximo de 2048 × 2048 px. El teléfono cargará la imagen.", "en": "Use a public PNG over HTTPS. Recommended: 128 × 128 px; maximum: 2048 × 2048 px. The phone will load the image."},
    "Selecionar todos": {"es": "Seleccionar todos", "en": "Select all"},
    "Outros endpoints (um por linha, host:porta)": {"es": "Otros endpoints (uno por línea, host:puerto)", "en": "Other endpoints (one per line, host:port)"},
    "MasterDNS avançado": {"es": "MasterDNS avanzado", "en": "Advanced MasterDNS"},
    "O motor testa o MTU automaticamente. Deixe os limites vazios para manter os padrões.": {"es": "El motor determina la MTU automáticamente. Deja los límites vacíos para conservar los valores predeterminados.", "en": "The engine tests MTU automatically. Leave the limits blank to keep the defaults."},
    "Modo de conexão": {"es": "Modo de conexión", "en": "Connection mode"},
  };
  const t = (message) => Object.hasOwn(messages, message) ? messages[message][locale] ?? message : message;

  // Run before the dashboard starts loading records. Never walk or alter live
  // content (user labels, config values, APK metadata, logs, or app texts).
  function staticLabels(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.parentElement?.closest('script, style, [translate="no"]')) continue;
      const text = node.data.trim();
      if (text && t(text) !== text) node.data = node.data.replace(text, t(text));
    }
    root.querySelectorAll('[aria-label], [title], [placeholder]').forEach((el) => {
      if (el.closest('[translate="no"]')) return;
      for (const attr of ['aria-label', 'title', 'placeholder']) {
        if (el.hasAttribute(attr)) el.setAttribute(attr, t(el.getAttribute(attr)));
      }
    });
  }

  function mount() {
    staticLabels(document.documentElement);
    const select = document.getElementById('panelLocale');
    if (!select) return;
    select.value = locale;
    select.addEventListener('change', () => {
      if (!supported.includes(select.value) || select.value === locale) return;
      if (!document.dispatchEvent(new Event('lumex:before-language-change', { cancelable: true }))) {
        select.value = locale;
        return;
      }
      const saved = select.value;
      try { localStorage.setItem(key, saved); }
      catch (_) { select.value = locale; return; }
      location.reload();
    });
  }

  function loginError(message) {
    const retry = /^Muitas tentativas\. Tente novamente em (\d+) min\.$/.exec(message);
    return retry ? t('Muitas tentativas. Tente novamente em {minutes} min.').replace('{minutes}', retry[1]) : t(message);
  }
  window.LumeXLocale = Object.freeze({ locale, t, loginError, mount });
})();
