import logo from "../assets/logo_maior.png";
import { Link } from "react-router-dom";

function Sidebar() {
    return (
        <aside className="sidebar">
            <div className="brand">
                <Link to="/dashboard" className="brand">
                <img src={logo} className="brand-logo" alt="Bautrack" />
                </Link>
                <div>
                    <strong>Bautrack</strong>
                    <span>Gestão de obras</span>
                </div>
            </div>

            <nav className="nav-list" aria-label="Modulos do sistema">
                <a href="#obras">Obras</a>
                <a href="#metas">Metas</a>
                <a href="#equipe">Equipe</a>
            </nav>

            <section className="pilot-box">
                <span className="eyebrow">Piloto real</span>
                <strong>semanas</strong>
                <p>
                    Coleta de metas, fotos, custos e clima para medir impacto operacional.
                </p>
            </section>
        </aside>
    );
}

export default Sidebar;
