# Portfólio · Claw Machine

Portfólio de Valdivino Neto em formato de máquina de garra 3D. O visitante insere a moeda, move a garra com o joystick e pega uma cápsula, que abre o case do projeto.

## Estrutura

```
index.html        marcação e metatags
css/style.css     estilos
js/main.js        cena 3D, interações e conteúdo dos cases
fonts/            Alien Block (título), com a licença OFL
img/              imagens dos cases
  facelift-*.jpg  case Facelift da Home
  mb/             telas usadas nos shots animados do Facelift
  jp/             telas e shots da Jornada de primeiros passos
  coin/           frente e verso da moeda
```

## Teclado

Enter leva até a máquina e insere a moeda, as setas ← → escolhem a cápsula e espaço desce o gancho.

## Tecnologia

- three.js r128, carregado do cdnjs (não precisa instalar nada)
- WebGL, com fundo transparente sobre o HTML da abertura
- Sem build: é um site estático

## Rodar localmente

Abrir o `index.html` direto no navegador pode bloquear as imagens. Use um servidor simples:

```
python3 -m http.server 8000
```

e acesse http://localhost:8000

## Publicar no GitHub Pages

1. Crie um repositório e envie estes arquivos para a branch `main`.
2. Em Settings > Pages, escolha "Deploy from a branch", branch `main`, pasta `/ (root)`.
3. O site fica em `https://<seu-usuario>.github.io/<nome-do-repo>/`.

## Pontos em aberto

- Conteúdo dos cases de Phoenix Energy e Acerto (hoje aparece "Case study coming soon.")
- Texto do case da Jornada de primeiros passos
- Destino do link CONTACT no menu
- Imagem de prévia do link (`og:image`), que precisa do endereço final do site
