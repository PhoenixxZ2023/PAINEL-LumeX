# Painel LumeX — HCR TURBO de laboratório
Base: commit 052ca73a8202a113e35e85fe00de7f7743f5fd6a. Selecione SSH HCR TURBO (Laboratório) apenas em instalação de teste. O perfil é enviado nas duas respostas assinadas apenas para clientes que anunciam a capacidade ssh-hcr-turbo-lab. Só se aceitam nos envios perfis com destino 127.0.0.1 ou 10.0.2.2. Perfil não substitui HCR 2.0 e não distribui credenciais do painel.

Verificação: node --test test/hardening.test.js em lumex-server. Nenhum ambiente em produção foi atualizado.
