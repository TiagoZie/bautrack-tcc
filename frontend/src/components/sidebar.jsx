import logo from "../assets/logo_maior.png";

function Sidebar() {
    return (
        <aside className="sidebar">
            <div className="brand">
                <img src={logo} className="brand-logo" alt="Bautrack" />
                <div>
                    <strong>Bautrack</strong>
                    <span>Gestão de obras</span>
                </div>
            </div>

            <nav className="nav-list" aria-label="Modulos do sistema">
                <a href="#obras">Obras</a>
                <a href="#metas">Metas</a>
                <a href="#whatsapp">WhatsApp</a>
                <a href="#custos">Custos</a>
                <a href="#analises">Análises</a>
            </nav>

            <section className="pilot-box">
                <span className="eyebrow">Piloto real</span>
                <strong>7 semanas</strong>
                <p>
                    Coleta de metas, fotos, custos e clima para medir impacto operacional.
                </p>
            </section>
        </aside>
    );
}

export default Sidebar;