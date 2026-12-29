# Segurança do gRPC: migração de credenciais sem quebrar clientes legados

Status: proposta de arquitetura para homologação — não altera o comportamento do servidor.

## 1. Situação observada

O método `GetMobileBundle` e o método legado `GetConfig` retornam perfis publicados a clientes sem autenticação de dispositivo. A assinatura `x-reply-sig` comprova a integridade/origem do payload, mas não autentica quem o solicitou nem torna confidencial o conteúdo.

A normalização atual remove `auth`, `username` e `password` de alguns modos HCR/BHTTP, e o sanitizador `protocols602.mobile` cria projeções restritas para os modos cobertos por `protocols602.modes`. Os demais modos legados seguem por `normalizeConfigForApp` com cópia do objeto original. Portanto, a exposição não deve ser tratada como uniforme: é necessário testar cada modo e cada versão de cliente.

## 2. Objetivos e invariantes

- Não revogar nem alterar silenciosamente perfis usados por APKs já instalados.
- Não retirar campos de autenticação do formato legado antes de existir caminho de migração e fallback controlado.
- Não registrar tokens, senhas, UUIDs, chaves ou payloads sensíveis nos logs.
- Separar metadados públicos de conexão de credenciais secretas.
- Permitir revogação por instalação/dispositivo e expiração curta de credenciais novas.
- Manter assinatura de resposta; assinatura e autenticação são controles diferentes.
- TLS deve ser obrigatório no caminho novo. O modo h2c não pode transportar segredos.

## 3. Contrato de compatibilidade em fases

### Fase 0 — inventário e baseline (sem mudança de produção)

1. Criar fixtures representativas por modo: SSH direto/proxy, WS, HCR2, HCR forjado/gamer, BHTTP v1/v2, XHTTP, DNSTT, VayDNS, Slipstream, Soar, Xray/V2Ray, OpenVPN, WireGuard, Hysteria e demais modos presentes no schema.
2. Registrar apenas nomes de campos e classes de sensibilidade, nunca valores reais.
3. Testar `GetMobileBundle` e `GetConfig` com cliente sem capability, cliente antigo e cliente com capability nova.
4. Confirmar no APK a leitura dos campos atuais e a estratégia de fallback. Nenhuma remoção de campo nesta fase.

### Fase 1 — envelope v2 opt-in

Adicionar um caminho versionado e opt-in, anunciado por capability explícita (ex.: `lx-grpc-auth-v2`) e/ou RPC separado. Não mudar o payload dos clientes antigos.

O envelope v2 deve conter:
- `schemaVersion` e `credentialMode`;
- metadados públicos do perfil (host, porta, transporte, SNI, path, fingerprint e parâmetros não secretos);
- referência opaca de credencial, sem senha/UUID/chave privada;
- identificador da instalação e prazo de validade do material emitido.

O cliente novo solicita credenciais por canal TLS autenticado. Preferência: enrollment de dispositivo com token de ativação de uso único, troca por credencial de instalação e rotação/revogação. Não usar IMEI, serial ou identificadores de hardware persistentes. Armazenar segredo no Android Keystore.

### Fase 2 — credenciais por instalação

- Emitir credenciais curtas e limitadas ao perfil/conta necessário.
- Vincular emissão à instalação registrada; permitir bloquear, expirar e rotacionar sem trocar o perfil público.
- Aplicar rate limit por instalação e IP, limites de concorrência e auditoria sem segredos.
- Respostas de credenciais não devem ser cacheadas por proxies/CDN.
- TLS obrigatório e validação de hostname/certificado no cliente.

### Fase 3 — convivência e migração

- Clientes antigos continuam recebendo o formato legado enquanto a compatibilidade for oficialmente suportada.
- Clientes novos usam v2 quando anunciam a capability e concluem enrollment.
- O painel deve mostrar quantos clientes/versões ainda usam legado, sem expor credenciais.
- Só após telemetria suficiente, comunicação e plano de atualização será possível desativar a entrega de segredos no legado. Essa decisão exige uma versão mínima de app publicada e uma janela de migração explícita.

## 4. Matriz de testes obrigatória

| Caso | Resultado esperado |
|---|---|
| Cliente antigo sem capability | Payload idêntico ao contrato legado atual |
| Cliente novo sem enrollment | Metadados públicos; nenhuma credencial secreta |
| Cliente novo enrolled | Credencial de curta duração, vinculada à instalação |
| Instalação revogada | RPC de credenciais retorna PERMISSION_DENIED |
| Token de enrollment reutilizado | Rejeitado |
| Token expirado | Rejeitado |
| TLS ausente no endpoint v2 | Conexão recusada |
| Assinatura inválida | Cliente rejeita payload |
| Perfil convertido no painel | Campos legados não ressuscitam credenciais antigas |
| Todos os modos/protocolos | Projeção validada por allowlist, sem cópia indiscriminada de objeto |

## 5. Decisões que não devem ser tomadas nesta etapa

- Não remover `username`, `password`, `uuid`, `auth` ou chaves de todos os perfis em um único commit.
- Não considerar `x-reply-sig` como autenticação do cliente.
- Não considerar rate limit por IP como controle de acesso.
- Não habilitar v2 em produção antes do suporte correspondente no APK.
- Não alterar a porta gRPC, certificados, DNS ou firewall da VPS durante a migração.

## 6. Critérios de aceite

1. Testes de contrato comprovam que os clientes legados continuam recebendo o mesmo formato.
2. Testes negativos demonstram que credenciais v2 não podem ser obtidas sem enrollment válido.
3. Revogação, expiração, rotação e replay estão cobertos por testes automatizados.
4. TLS e validação de certificado são obrigatórios no v2.
5. Nenhum segredo aparece em logs, métricas, fixtures versionadas ou respostas públicas.
6. Testes instrumentados no APK confirmam a conexão com os perfis existentes e com os novos.
7. Revisão de segurança e homologação aprovadas antes de qualquer ativação em produção.
