import logo from "../assets/logo_maior.png";
import { Link, useLocation } from "react-router-dom";

function Sidebar() {
    const location = useLocation();
    const activeSection = location.pathname === "/" && location.hash === "#metas" ? "metas" : "obras";

    return (
        <aside className="sidebar">
            <div className="brand">
                <Link to="/" className="brand">
                <img src={logo} className="brand-logo" alt="Bautrack" />
                </Link>
                <div>
                    <strong>Bautrack</strong>
                    <span>Gestão de obras</span>
                </div>
            </div>

            <nav className="nav-list" aria-label="Modulos do sistema">
                <Link
                    to={{ pathname: "/", hash: "#obras" }}
                    className={activeSection === "obras" ? "is-active" : undefined}
                    aria-current={activeSection === "obras" ? "page" : undefined}
                >
                    Obras
                </Link>
                <Link
                    to={{ pathname: "/", hash: "#metas" }}
                    className={activeSection === "metas" ? "is-active" : undefined}
                    aria-current={activeSection === "metas" ? "page" : undefined}
                >
                    Metas
                </Link>
                <Link to="/equipe">Equipe</Link>
            </nav>
        </aside>
    );
}

export default Sidebar;
